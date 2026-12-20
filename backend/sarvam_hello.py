"""One Sarvam chat call. Run from backend/:  .venv/bin/python sarvam_hello.py"""

import os
from pathlib import Path

from dotenv import load_dotenv
from sarvamai import SarvamAI

load_dotenv(Path(__file__).parent / ".env")

client = SarvamAI(api_subscription_key=os.environ["SARVAM_API_KEY"])
response = client.chat.completions(
    model="sarvam-105b",
    messages=[{"role": "user", "content": "Ek line mein Hinglish mein namaste bolo."}],
)
print(response.choices[0].message.content)
