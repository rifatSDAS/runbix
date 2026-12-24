---
name: weather-check
description: Scores weather for running and biking as Good, Moderate or Bad with a 0-100% score. Use when the user asks whether conditions suit a run or ride, which day or hour is best to run or cycle, or wants a running or biking forecast for a place.
---

# Weather check for running and biking

1. **Get the place and time.** Ask only if the place is missing. Default to today.
2. **Get the forecast** with an available weather tool. If there is none, use web search and prefer a national weather service. Never fill in a value from memory or by guessing.
   - Required: temperature, chance of precipitation in percent, and wind speed.
   - Optional: humidity, UV index, pollen as a count.
   - Leave out anything the source does not give. Rain in mm is not a chance of precipitation. A pollen level such as "high" is not a count. Use sustained wind for the score and mention gusts separately.
   - If a required value is missing, say so and give general advice without a score.
3. **Run the scoring script.** Do not work out scores yourself. Give one entry per hour or day being compared. Keep the source's units by choosing the matching key.

```bash
python3 "${CLAUDE_SKILL_DIR}/scripts/score.py" <<'JSON'
{"lat": 48.1, "periods": [
  {"label": "Sat 09:00", "temp_c": 12, "precip_pct": 10, "wind_kmh": 14, "humidity": 55, "uv": 2}
]}
JSON
```

   Keys: `temp_c` or `temp_f`; `wind_kmh`, `wind_mph` or `wind_ms`; `precip_pct`; `humidity`; `uv`; `pollen`. If the script cannot run, say that no RunBiX score is available.

4. **Answer** with the best time first, then the running and biking rating and score, the reasons, and the forecast source. Name the factors listed in `missing`.

## Safety comes before the score

A "Bad" factor limits the overall rating to "Moderate" at best, but the percentage is an average and can still look high.

- If `limiting_factors` is not empty, name those factors before the rating, and explain that they lowered it if the percentage is 80 or more.
- Check for official weather warnings, thunderstorms, ice, extreme heat or cold, smoke and strong gusts. If one applies, advise against going out or suggest another time, whatever the score says.
- The score is general guidance, not medical advice.
