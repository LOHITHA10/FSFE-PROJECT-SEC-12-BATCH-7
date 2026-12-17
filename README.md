# SkyCheck: Online Check-In

*Skip the queue. Start your journey.*

SkyCheck is a web-based **Airlines Online Check-In Portal**. A passenger finds a booking with a PNR or
e-ticket number and last name, picks passengers, confirms details, chooses seats, optionally applies
debit-card lounge access, reviews, and gets boarding passes with QR codes. Works on desktop and phones.

> Student prototype for course 26SC1204E (Full Stack Development: Front End Frameworks).
> All bookings, cards and lounges are sample data. There is no real airline backend.

## Screenshots
| Home | Find booking (ticket form) |
|---|---|
| ![Home](screenshots/1-home.png) | ![Find booking](screenshots/2-find-booking-ticket.png) |

| Seat map | Boarding passes |
|---|---|
| ![Seat map](screenshots/3-seat-map.png) | ![Boarding pass](screenshots/4-boarding-pass.png) |

## Project documents
See the `docs` folder: abstract, working principle, feature review and project sheet.

## The six steps
Find booking, Trip, Details, Seats, Review, Boarding pass.

## Features
- Lookup by PNR or e-ticket number, with validation
- Check-in window: opens 48 h before; closes 60 min (domestic) or 120 min (international) before
- Blocked cases: special assistance (counter only) and pending payment
- Multi-passenger booking, infants checked in with an adult, partial check-in and "check in remaining passengers"
- Domestic ID or international passport details (passport must be valid 6+ months)
- Seat map with taken seats, extra-legroom rows and automatic assignment; meal and bag choices
- Debit-card lounge access: spend, visits left, departure terminal and voucher code (made-up cards)
- Optional priority services (priority boarding, fast-track security, bag and gate assistance) and a personal greeting
- Premium styling: black and gold theme, engraved pattern, gold hairline frames, card-chip boarding pass
- Review step with dangerous goods and terms declarations
- Boarding passes with QR codes (international gets a confirmation), print, wallet and email (demo)
- Live countdown, route and takeoff animations (off for reduced motion), responsive layout
- Only the last 4 characters of IDs and cards are stored; passenger text inserted with `textContent`

## How to run
Extract the zip first, then double-click `index.html`. Or open the single file `SkyCheck.html`.

## Demo bookings
| PNR | Last name | E-ticket | What happens |
|---|---|---|---|
| ABC123 | David | 098-2145678901 | Family of 3: full flow |
| DEF321 | Samuel | 098-2145678902 | Lounge in a different terminal |
| DXB202 | Joseph | 098-2145678903 | International |
| XYZ789 | Isaac | 098-2145678904 | Not open yet |
| LMN456 | Daniel | 098-2145678905 | Closed |
| SPL900 | Abraham | 098-2145678906 | Special assistance |
| PAY404 | Thomas | 098-2145678907 | Payment pending |

## Demo lounge cards (made up)
Classic (no benefit), Gold, Platinum, Platinum low spend (blocked), Titanium (visits used).

## Structure
```
index.html   css/style.css   js/bookings.js   js/script.js   js/qrcode.js (MIT)
```

## Testing
63 automated browser tests (Playwright) pass.

## Technologies
HTML5, CSS3 (Flexbox, Grid, media queries), JavaScript, localStorage, `qrcode-generator`.
