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
3. **Score each hour or day** with the rules below. Work through every step, then check the arithmetic once more before answering.
4. **Answer** with the best time first, then the running and biking rating and score, the reasons, and the forecast source. Name the factors that were left out.

## Scoring rules

**Units.** Convert to °C and km/h first. °C = (°F - 32) × 5 / 9. km/h = mph × 1.609 or m/s × 3.6.

**Climate zone.** Ignore the sign of the latitude. Up to 23.5 is Equatorial, up to 66.5 is Mid-Latitude, and above that is Polar.

**Rate each available factor.** Use the row for the zone. Check Good first, then Moderate. Anything else is Bad. Limits are included in the range.

| Zone | Factor | Good | Moderate |
| --- | --- | --- | --- |
| Equatorial | Temperature °C | 18 to 27 | 27 to 32 |
| Equatorial | Precipitation % | up to 20 | up to 50 |
| Equatorial | Wind km/h | up to 16 | up to 24 |
| Equatorial | Humidity % | 40 to 60 | 60 to 80 |
| Equatorial | UV index | up to 5 | up to 8 |
| Equatorial | Pollen count | up to 50 | up to 100 |
| Mid-Latitude | Temperature °C | 10 to 22 | 2 to 10, or 22 to 29 |
| Mid-Latitude | Precipitation % | up to 20 | up to 50 |
| Mid-Latitude | Wind km/h | up to 16 | up to 24 |
| Mid-Latitude | Humidity % | 30 to 60 | 60 to 80 |
| Mid-Latitude | UV index | up to 3 | up to 6 |
| Mid-Latitude | Pollen count | up to 50 | up to 150 |
| Polar | Temperature °C | 10 to 16 | 2 to 10 |
| Polar | Precipitation % | up to 20 | up to 40 |
| Polar | Wind km/h | up to 16 | up to 32 |
| Polar | Humidity % | 40 to 60 | 20 to 40 |
| Polar | UV index | up to 3 | up to 6 |
| Polar | Pollen count | up to 20 | up to 50 |

**Points.** Good is 2, Moderate is 1, Bad is 0.

**Running score.** Add the points, divide by 2 × the number of factors rated, and multiply by 100.

**Biking score.** Precipitation and wind have weight 1.5. Every other factor has weight 1. Add points × weight, divide by 2 × the sum of the weights used, and multiply by 100.

**Overall rating.** 80 or more is Good, 40 or more is Moderate, and less is Bad. If any factor is Bad, the rating is Moderate at best. Decide the rating before rounding, then show the score as a whole number.

**Example.** Munich (Mid-Latitude), 6 °C, 100% precipitation, 18 km/h wind, 86% humidity, UV 0. The points are 1, 0, 1, 0 and 2. Running is 4 / 10 = 40%, Moderate. Biking is (1 + 0 + 1.5 + 0 + 2) / 12 = 37.5%, shown as 38%, Bad.

## Safety comes before the score

A "Bad" factor limits the overall rating to "Moderate" at best, but the percentage is an average and can still look high.

- If any factor is Bad, name it before the rating, and explain that it lowered the rating if the score is 80 or more.
- Check for official weather warnings, thunderstorms, ice, extreme heat or cold, smoke and strong gusts. If one applies, advise against going out or suggest another time, whatever the score says.
- The score is general guidance, not medical advice.
