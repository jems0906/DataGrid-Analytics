from io import StringIO

import pandas as pd
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user_id
from app.core.db import get_db
from app.models.dataset import Dataset, DatasetRow
from app.models.datasource import DatasourceConnection
from app.schemas.dataset import DatasetDetail, DatasetSummary, PivotRequest, PivotResponse
from app.services.datasource import run_query

router = APIRouter(prefix="/datasets", tags=["datasets"])


class ImportFromConnectionRequest(BaseModel):
    connection_id: int
    sql: str
    dataset_name: str


class CellUpdateRequest(BaseModel):
    key: str
    value: str | int | float | bool | None


@router.get("", response_model=list[DatasetSummary])
def list_datasets(
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id),
):
    datasets = db.scalars(
        select(Dataset).where(Dataset.owner_id == user_id).order_by(Dataset.id.desc())
    ).all()
    return datasets


@router.post("/upload-csv", response_model=DatasetSummary)
async def upload_csv(
    dataset_name: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id),
):
    content = await file.read()
    text = content.decode("utf-8", errors="replace")

    df = pd.read_csv(StringIO(text))
    df = df.fillna("")
    columns = [str(col) for col in df.columns.tolist()]

    dataset = Dataset(name=dataset_name, source_type="csv", columns=columns, owner_id=user_id)
    db.add(dataset)
    db.flush()

    rows = []
    for idx, row in enumerate(df.to_dict(orient="records")):
        normalized = {k: (v.item() if hasattr(v, "item") else v) for k, v in row.items()}
        rows.append(DatasetRow(dataset_id=dataset.id, row_index=idx, data=normalized))

    db.bulk_save_objects(rows)
    db.commit()
    db.refresh(dataset)
    return dataset


@router.post("/import-from-connection", response_model=DatasetSummary)
def import_from_connection(
    payload: ImportFromConnectionRequest,
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id),
):
    connection = db.get(DatasourceConnection, payload.connection_id)
    if not connection or connection.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Connection not found")

    records = run_query(connection.config, payload.sql)
    if not records:
        raise HTTPException(status_code=400, detail="Query returned no data")

    columns = list(records[0].keys())
    dataset = Dataset(name=payload.dataset_name, source_type=connection.type, columns=columns, owner_id=user_id)
    db.add(dataset)
    db.flush()

    rows = [DatasetRow(dataset_id=dataset.id, row_index=i, data=record) for i, record in enumerate(records)]
    db.bulk_save_objects(rows)

    db.commit()
    db.refresh(dataset)
    return dataset


@router.get("/{dataset_id}", response_model=DatasetDetail)
def get_dataset(
    dataset_id: int,
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id),
):
    dataset = db.get(Dataset, dataset_id)
    if not dataset or dataset.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Dataset not found")

    rows = db.scalars(
        select(DatasetRow)
        .where(DatasetRow.dataset_id == dataset_id)
        .order_by(DatasetRow.row_index.asc())
    ).all()

    return DatasetDetail(
        id=dataset.id,
        name=dataset.name,
        source_type=dataset.source_type,
        columns=dataset.columns,
        rows=[{"row_index": r.row_index, "data": r.data} for r in rows],
    )


@router.patch("/{dataset_id}/rows/{row_index}")
def update_cell(
    dataset_id: int,
    row_index: int,
    payload: CellUpdateRequest,
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id),
):
    dataset = db.get(Dataset, dataset_id)
    if not dataset or dataset.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Dataset not found")

    row = db.scalar(
        select(DatasetRow).where(
            DatasetRow.dataset_id == dataset_id,
            DatasetRow.row_index == row_index,
        )
    )
    if not row:
        raise HTTPException(status_code=404, detail="Row not found")

    row.data[payload.key] = payload.value
    db.add(row)
    db.commit()

    return {"ok": True}


@router.post("/{dataset_id}/pivot", response_model=PivotResponse)
def pivot_dataset(
    dataset_id: int,
    payload: PivotRequest,
    db: Session = Depends(get_db),
    user_id: str = Depends(get_current_user_id),
):
    dataset = db.get(Dataset, dataset_id)
    if not dataset or dataset.owner_id != user_id:
        raise HTTPException(status_code=404, detail="Dataset not found")

    rows = db.scalars(select(DatasetRow).where(DatasetRow.dataset_id == dataset_id)).all()
    if not rows:
        return PivotResponse(records=[])

    records = [r.data for r in rows]
    frame = pd.DataFrame(records)

    try:
        pivot = pd.pivot_table(
            frame,
            index=[payload.index],
            columns=[payload.columns] if payload.columns else None,
            values=payload.values,
            aggfunc=payload.aggfunc,
            fill_value=0,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Pivot error: {exc}") from exc

    pivot = pivot.reset_index()
    if isinstance(pivot.columns, pd.MultiIndex):
        pivot.columns = ["_".join([str(c) for c in col if c != ""]).strip("_") for col in pivot.columns]

    return PivotResponse(records=pivot.to_dict(orient="records"))
