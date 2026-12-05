from contextlib import asynccontextmanager
from pathlib import Path
from secrets import randbits
from typing import Annotated, Literal

from fastapi import FastAPI, Query, Request, Response
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from .generator import Generator, player_url
from .practice import Form, Harmony, PracticeTrack, make_practice


Key = Literal["C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb",
              "G", "G#", "Ab", "A", "A#", "Bb", "B"]

Mode = Literal["major", "minor"]
Mood = Literal["dreamy", "uplifting", "melancholic", "romantic", "nostalgic",
               "tense", "jazz", "epic", "aggressive", "any"]
Genre = Literal["any", "pop", "rock", "country", "alternative", "pop rock", "punk",
                "metal", "rap", "soul", "jazz", "reggae", "electronic"]


class Settings(BaseModel):
    model_config = ConfigDict(extra="forbid")
    key: Key = "D"
    mode: Mode = "minor"
    mood: Mood = "dreamy"
    genre: Genre = "any"
    length: int = Field(4, ge=2, le=16)
    seed: int | None = Field(None, ge=0, le=2**32 - 1)
    bpm: int = Field(30, ge=20, le=180)


class Phrase(BaseModel):
    bpm: int
    seed: int
    chords: list[str]
    voicings: list[list[int]]
    strudel: str
    play_url: str


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.generator = Generator()
    yield


app = FastAPI(
    title="RoboEno", version="0.1.0", lifespan=lifespan,
    description="Generate chord phrases and solo-practice charts for the RoboEno player, with MIDI voicings and Strudel export.",
)
web = Path(__file__).with_name("web")
app.mount("/ui", StaticFiles(directory=web), name="ui")


def generate(generator: Generator, settings: Settings) -> Phrase:
    seed = settings.seed if settings.seed is not None else randbits(32)
    degrees = generator.sample(settings.mode, settings.mood, settings.genre, settings.length, seed)
    chords, voicings, code = generator.arrange(degrees, settings.key, settings.mode, bpm=settings.bpm)
    return Phrase(bpm=settings.bpm, seed=seed, chords=chords, voicings=voicings, strudel=code, play_url=player_url(code))


@app.get("/", include_in_schema=False)
def index():
    return FileResponse(web / "index.html")


@app.get("/health")
def health():
    return {"status": "ready", "model": "chordcraft-int8", "device": "cpu"}


@app.get("/generate")
def generate_phrase(request: Request, response: Response, settings: Annotated[Settings, Query()]) -> Phrase:
    response.headers["Cache-Control"] = "no-store"
    return generate(request.app.state.generator, settings)


@app.get("/play", response_class=RedirectResponse)
def open_strudel(request: Request, settings: Annotated[Settings, Query()]):
    phrase = generate(request.app.state.generator, settings)
    return RedirectResponse(phrase.play_url, status_code=303, headers={"Cache-Control": "no-store"})


@app.get("/practice")
def practice_track(request: Request, response: Response, key: Key | None = None,
                   form: Form | Literal["random"] = "AABA", harmony: Harmony = "model", mode: Mode | None = None,
                   mood: Mood | None = None, genre: Genre | None = None,
                   length: Annotated[int | None, Query(ge=2, le=16)] = None,
                   bpm: Annotated[int | None, Query(ge=20, le=180)] = None,
                   seed: Annotated[int | None, Query(ge=0, le=2**32 - 1)] = None) -> PracticeTrack:
    response.headers["Cache-Control"] = "no-store"
    return make_practice(request.app.state.generator, randbits(32) if seed is None else seed, key, form, bpm,
                         mode=mode, mood=mood, genre=genre, length=length, harmony=harmony)
