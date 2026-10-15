import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.document import CategoryCount, DocumentRead
from app.schemas.issue import IssueRead
from app.schemas.taxonomy import BoilerCategoryBrief

# Mirrors app.models.boiler.BOILER_FEATURES; a Literal so the OpenAPI schema lists them.
BoilerFeature = Literal[
    "high_efficiency",
    "automatic_operation",
    "low_emissions",
    "condensing_technology",
    "compact_design",
    "remote_monitoring",
    "multi_fuel",
    "quiet_operation",
]


class SpecificationRow(BaseModel):
    label: str = Field(min_length=1, max_length=120)
    value: str = Field(min_length=1, max_length=500)


class _OutputRange(BaseModel):
    @model_validator(mode="after")
    def _range_in_order(self):
        low, high = getattr(self, "output_min_kw", None), getattr(self, "output_max_kw", None)
        if low is not None and high is not None and low > high:
            raise ValueError("output_min_kw cannot be greater than output_max_kw")
        return self


class BoilerModelBase(_OutputRange):
    name: str = Field(min_length=1, max_length=200)
    category_id: uuid.UUID | None = None
    manufacturer: str | None = Field(default=None, max_length=200)
    model_number: str | None = Field(default=None, max_length=120)
    series: str | None = Field(default=None, max_length=120)
    fuel_type: str | None = Field(default=None, max_length=80)
    output_min_kw: float | None = Field(default=None, ge=0)
    output_max_kw: float | None = Field(default=None, ge=0)
    description: str | None = None
    features: list[BoilerFeature] = Field(default_factory=list)
    specifications: list[SpecificationRow] = Field(default_factory=list, max_length=60)
    is_active: bool = True


class BoilerModelCreate(BoilerModelBase):
    pass


class BoilerModelUpdate(_OutputRange):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    category_id: uuid.UUID | None = None
    manufacturer: str | None = Field(default=None, max_length=200)
    model_number: str | None = Field(default=None, max_length=120)
    series: str | None = Field(default=None, max_length=120)
    fuel_type: str | None = Field(default=None, max_length=80)
    output_min_kw: float | None = Field(default=None, ge=0)
    output_max_kw: float | None = Field(default=None, ge=0)
    description: str | None = None
    features: list[BoilerFeature] | None = None
    specifications: list[SpecificationRow] | None = Field(default=None, max_length=60)
    is_active: bool | None = None


class BoilerModelRead(BoilerModelBase):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    slug: str
    category: BoilerCategoryBrief | None = None
    image_url: str | None = None
    created_at: datetime
    updated_at: datetime
    document_count: int = 0


class BoilerModelDetail(BoilerModelRead):
    categories: list[CategoryCount] = []
    open_issue_count: int = 0


class QuickSearchResponse(BaseModel):
    query: str
    boiler_models: list[BoilerModelRead]
    documents: list[DocumentRead]
    issues: list[IssueRead] = []
