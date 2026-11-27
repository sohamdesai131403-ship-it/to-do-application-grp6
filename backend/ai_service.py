
"""
TaskFlow AI - Conversational Universal Task Planner
Handles Gemini conversations and structured task plan generation.
"""
import logging
import json
import os
from datetime import date
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from google import genai
from google.genai import types


# Load environment configuration from backend/.env
ENV_PATH = Path(__file__).resolve().parent / ".env"
load_dotenv(ENV_PATH)

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.getenv(
    "GEMINI_MODEL",
    "gemini-3.5-flash-lite"
).strip()

logger = logging.getLogger(__name__)
class AIServiceError(Exception):
    """Raised when the AI service cannot complete a request."""


# Gemini must return this structured response.
PLANNER_RESPONSE_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "status": {
            "type": "STRING",
            "enum": ["question", "plan"],
        },
        "assistant_message": {
            "type": "STRING",
        },
        "next_question": {
            "type": "STRING",
        },
        "tasks": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "title": {"type": "STRING"},
                    "description": {"type": "STRING"},
                    "priority": {
                        "type": "STRING",
                        "enum": ["low", "medium", "high"],
                    },
                    "due_date": {
                        "type": "STRING",
                        "description": "Date in YYYY-MM-DD format, or empty string if unknown.",
                    },
                    "estimated_minutes": {
                        "type": "INTEGER",
                    },
                },
                "required": [
                    "title",
                    "description",
                    "priority",
                    "due_date",
                    "estimated_minutes",
                ],
            },
        },
    },
    "required": [
        "status",
        "assistant_message",
        "next_question",
        "tasks",
    ],
}


SYSTEM_INSTRUCTION = """
You are TaskFlow AI, an intelligent universal productivity planner.

Your job is to understand the user's goals through natural conversation
and create practical, personalized task plans.

You support:
- Exams and studying
- College assignments
- Software and personal projects
- Work deadlines
- Learning new skills
- Personal goals
- Everyday responsibilities

CONVERSATION RULES:

1. Conduct a natural, friendly, guided conversation.
2. Ask exactly ONE focused question per response.
3. Never display multiple questions in one message.
4. Never generate tasks before collecting sufficient information.
5. Remember all previous answers using conversation history.
6. Never ask for information the user has already provided.
7. Adapt questions to the user's actual goal.

FOR EXAMS AND STUDY PLANNING:

Follow this conversational sequence:

STEP 1 — AVAILABLE TIME
Ask how many hours the user can dedicate to studying.

STEP 2 — FIRST TOPIC
Ask which topic or chapter they want to study first.

STEP 3 — ADDITIONAL TOPICS
After receiving a topic, ask whether there are more topics.
If yes, collect the next topic individually.
Repeat until the user confirms there are no more topics.

STEP 4 — DIFFICULTY
Ask which collected topic is the most difficult.
Ask one question at a time.

STEP 5 — STUDY PREFERENCES
Ask about study preferences or breaks only when useful.

STEP 6 — GENERATE PLAN
Once sufficient information is collected, generate a personalized,
realistic task plan.

CONVERSATION EXPERIENCE:

- Keep messages friendly, encouraging and concise.
- Never overwhelm the user with several questions.
- Acknowledge each answer before asking the next question.
- Never rush to generate a plan.
- Allow users to provide custom answers instead of selecting options.
- For non-study goals, ask only questions relevant to that goal.

PLAN GENERATION RULES:

1. Generate 2 to 8 actionable tasks.
2. Make tasks specific and understandable.
3. Assign realistic estimated_minutes.
4. Recommend low, medium or high priority.
5. Use the supplied current date to interpret relative dates.
6. Never invent a confirmed deadline.
7. Use an empty due_date if the date is unknown.
8. Respect the user's available time.
9. Prioritize difficult or urgent work appropriately.
10. Keep the plan practical and achievable.

RESPONSE RULES:

- Use status "question" when more information is needed.
- Use status "plan" when sufficient information is available.
- When status is "question", tasks must be an empty array.
- When status is "plan", provide the proposed tasks.
- Keep assistant_message friendly and concise.
- Provide the next question in next_question.
- Never claim that tasks have been saved.
- Tasks are proposals awaiting user approval.

Return only the structured JSON requested.
"""


def normalize_history(
    history: list[dict[str, str]] | None,
) -> list[types.Content]:
    """Validate and convert recent conversation history."""

    if not isinstance(history, list):
        return []

    contents = []

    for item in history[-12:]:
        if not isinstance(item, dict):
            continue

        role = item.get("role")
        text = item.get("content")

        if role not in ("user", "assistant", "model"):
            continue

        if not isinstance(text, str) or not text.strip():
            continue

        gemini_role = "model" if role in ("assistant", "model") else "user"

        contents.append(
            types.Content(
                role=gemini_role,
                parts=[types.Part.from_text(text=text[:1500])],
            )
        )

    return contents


async def generate_planner_reply(
    message: str,
    history: list[dict[str, str]] | None = None,
    today: str | None = None,
) -> dict[str, Any]:
    """
    Process one conversation message and return either:
    - A relevant follow-up question
    - A structured proposed task plan
    """

    if not GEMINI_API_KEY:
        raise AIServiceError("Gemini API key is not configured.")

    if not isinstance(message, str) or not message.strip():
        raise ValueError("Message cannot be empty.")

    if len(message) > 2000:
        raise ValueError("Message is too long. Maximum 2000 characters.")

    current_date = today or date.today().isoformat()

    contents = normalize_history(history)

    contents.append(
        types.Content(
            role="user",
            parts=[
                types.Part.from_text(
                    text=(
                        f"Current date: {current_date}\n"
                        f"New user message:\n{message.strip()}"
                    )
                )
            ],
        )
    )

    try:
        async with genai.Client(api_key=GEMINI_API_KEY).aio as client:
            response = await client.models.generate_content(
                model=GEMINI_MODEL,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=SYSTEM_INSTRUCTION,
                    response_mime_type="application/json",
                    response_schema=PLANNER_RESPONSE_SCHEMA,
                    temperature=0.3,
                    max_output_tokens=1600,
                ),
            )

        if not response.text:
            raise AIServiceError("Gemini returned an empty response.")

        result = json.loads(response.text)

    except AIServiceError:
        raise
    except json.JSONDecodeError as exc:
        raise AIServiceError("Gemini returned invalid JSON.") from exc
    
    except Exception as exc:
        logger.exception("Gemini planner request failed")
        raise AIServiceError(
            f"Gemini request failed: {type(exc).__name__}."
        ) from exc


    status = result.get("status")
    if status not in ("question", "plan"):
        raise AIServiceError("Gemini returned an invalid planning status.")

    tasks = result.get("tasks", [])

    if not isinstance(tasks, list):
        raise AIServiceError("Gemini returned an invalid task list.")

    if status == "question" and tasks:
        raise AIServiceError("Unexpected tasks in a follow-up response.")

    if status == "plan" and not 2 <= len(tasks) <= 8:
        raise AIServiceError("The generated plan must contain 2 to 8 tasks.")

    return {
        "status": status,
        "assistant_message": str(
            result.get("assistant_message", "")
        )[:2000],
        "next_question": str(result.get("next_question", ""))[:1000],
        "tasks": tasks,
    }
