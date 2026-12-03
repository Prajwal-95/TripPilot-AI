"""Weather forecast and conflict schemas."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field


class WeatherForecastOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    date: str
    temp_max: float | None = None
    temp_min: float | None = None
    precipitation_probability: int | None = None
    condition: str | None = None
    is_outdoor_friendly: bool | None = None
    # --- Open-Meteo extensions (optional for backward compatibility) ---
    latitude: float | None = None
    longitude: float | None = None
    wind_speed: float | None = None
    precipitation_sum: float | None = None
    is_available: bool = True
    source: str | None = None


class WeatherConflictOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    activity_id: str
    activity_title: str
    day_id: str
    date: str | None = None
    condition: str | None = None
    precipitation_probability: int | None = None
    suggested_action: str = "move_indoor_or_reschedule"


class WeatherHourlyOut(BaseModel):
    time: str
    temperature: float | None = None
    precipitation_probability: int | None = None
    wind_speed: float | None = None
    condition: str | None = None


class WeatherConflictsResponse(BaseModel):
    trip_id: str
    conflicts: list[WeatherConflictOut]
    total: int


class CopilotAskRequest(BaseModel):
    user_question: str = Field(min_length=1, max_length=2000)
    day_index: int | None = None


class CopilotAskResponse(BaseModel):
    summary: str
    suggested_actions: list[dict] = Field(default_factory=list)
    context: dict | None = None
    error: str | None = None


class OptimizeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    day_id: str
    apply: bool = False


class OptimizeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    day_id: str
    optimized_order: list[str]
    total_distance_m: float
    applied: bool


class DaySwapRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    from_day_id: str
    to_day_id: str


class DaySwapResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    swapped: list[str]
    new_order: list[int]


class WeatherForecastResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    trip_id: str
    forecasts: list[WeatherForecastOut] = Field(default_factory=list)
    conflicts: list[WeatherConflictOut] = Field(default_factory=list)
    total_conflicts: int = 0
    # --- Open-Meteo extensions (optional for backward compatibility) ---
    latitude: float | None = None
    longitude: float | None = None
    hourly: dict[str, list[WeatherHourlyOut]] = Field(default_factory=dict)
    source: str | None = None