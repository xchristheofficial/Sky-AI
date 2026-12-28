# Exact answers

Some questions have one right answer and no need for a model: 15% of 240, five miles in
kilometres, the date thirty days after 1 January, which weekday a date falls on. Those are
computed, in `server/quick/` and `server/dates/`, before the reference readers are tried.

```js
quickAnswer(text, { now, zone })   // → { answer, label } | undefined
```

| file | answers |
| --- | --- |
| `server/quick/expression.js` | `2 + 3 * 4`, `17 times 23`, `√144`, `5!`, `(1+2)^3`, `1 million divided by 7`, `half of 40`, `twice 21` |
| `server/quick/percent.js` | `15% of 240`, `20% off 80`, `what percent is 30 of 120`, a change from one number to another |
| `server/quick/units.js` | `5 miles in km`, `100 c to f`, `how many grams in a pound` |
| `server/dates/answers.js` | `days until`, `days between`, `30 days after`, `what day of the week`, an age, `how many days in February 2028`, `is 1900 a leap year`, `days until Christmas` |

Numbers written as words are numbers: `1 million divided by 7`, `half of 40`, `a third of 90`,
`double 12`, `twice 21` are expanded into the expression before it is folded, because the
scaling word sits between the digits and the operator. The reading is still shown, so the
working can be checked: `\`40/2\` = **20**`.

Calendar questions that need no clock answer without one. A month's length comes from day 0 of
the next month, so February 2028 is 29 days and February 2027 is 28; a leap year is Gregorian
(divisible by 4, not by 100 unless by 400), so 1900 is not one and 2000 is. Days with a fixed
date — Christmas, New Year, Halloween, Valentine's — resolve to the next one that has not
passed, or to the year you name.

## Why these live on the server now

The browser has answered arithmetic and units locally for a while; that stays, because it is
faster there. What was missing was every *other* client — the HTTP API, voice, the desktop
host — and the model itself, which used to do sums in tokens and get them wrong. The server
now answers them in microseconds, before any reader runs, and the answer arrives with the
reading shown so it can be checked by eye:

```
What is 17 times 23?          → `17 * 23` = **391**
What is 20% off 80?           → 20% off 80 is **64** (a saving of 16).
What is 5 miles in km?        → 5 miles is **8.04672 km**.
What date is 30 days after 1 January 2026?
                              → 30 days after 1 January 2026 is **31 January 2026**, a Saturday.
```

## The rules that keep it honest

- **No `eval`.** Expressions are tokenised and parsed by hand over `decimal.js`; the grammar
  is six operators, parentheses, factorial and a root. A question containing anything else is
  not an expression.
- **The library decides conversions.** `convert` — the same package the browser uses — owns
  the factors, so the two candidates for an answer can never disagree.
- **Dates are counted in whole days,** from `Date.UTC` day numbers, so no machine time zone
  and no daylight-saving change can move an answer. "Today" is today *in the caller's zone*,
  which is why `zone` is passed in.
- **Silence is still a value.** An unknown unit, a date the month does not have, a percentage
  change from zero: each returns `undefined` or says plainly why it cannot answer, and the
  model gets the question instead.
