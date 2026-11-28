# BillSplitz

**Good food. Easy splits.** A small web app for splitting a restaurant bill in Singapore dollars, with GST, service charge and tips worked out the same way a receipt does.

**Live site:** https://z1stea.github.io/BillSplitz/

![BillSplitz splitting a S$60.65 bill between four people by what each person ordered](docs/screenshot.jpg)

## Features

- **Two ways to split**
  - **Equal**: everyone pays the same (1 to 30 people).
  - **By person**: everyone enters what they ordered and pays for their own food, plus a share of GST, service and tip in proportion to it.
- **Singapore bill extras**
  - GST and service charge switches, with editable rates (9% and 10% by default).
  - GST is charged on food plus service charge, as in Singapore.
  - A **Nett price** option for bills that already include both.
- **Tips**: quick S$0 / 2 / 5 / 10 buttons or a custom amount.
- **Receipt-accurate rounding**
  - Each charge is rounded to the cent (half a cent rounds up), so the lines always add up to the total.
  - Any leftover cent goes to the last person, so the shares add up exactly.
- **Who paid**: pick the person who paid the whole bill to see what everyone else owes them, e.g. "Ben owes Amy S$15.47". The payer still pays their own share; they've just paid it already.
- **Copy split summary**: a ready-to-paste breakdown for the group chat, including who owes whom.
- **Light and dark themes**: your choice is remembered.
- **Works on phones**: no sign-up, nothing to install.

## How to run it

It's plain HTML, CSS and JavaScript, with no build step.

- **Quickest:** open `index.html` in your browser.
- **With a local server** (handy for testing on your phone over Wi-Fi):

  ```bash
  npx serve .
  ```

  or use the *Live Server* extension in VS Code.

## Running the tests

The maths has its own tests. You need [Node.js](https://nodejs.org/) 18 or newer; there's nothing to install.

```bash
npm test
```

The tests cover:

- GST and service rounding, including half-cent cases.
- Custom rates and nett prices.
- Equal and by-person splits, including the leftover cent.
- Who owes the person who paid.
- The copied summary.
- A check of 20,000 random bills: each one's breakdown must add up, match a receipt-style calculation and split back to the exact total, including what's owed to whoever paid.

## Project structure

| File | What it does |
|---|---|
| `index.html` | The page layout |
| `style.css` | All styling, including the dark theme and phone layout |
| `calculator.js` | The money maths only, with no page code, so it can be tested on its own |
| `script.js` | The page code: reads the form, shows results, handles buttons |
| `tests/calculator.test.js` | Tests for `calculator.js` |

**If GST changes:** update `DEFAULT_GST_RATE` at the top of `calculator.js`, then run `npm test`.

## Contributing

1. Pull the latest `main`, then create a branch:

   ```bash
   git checkout -b my-change
   ```

2. Make your change and check it in the browser.
3. Run `npm test`.
4. Push the branch and open a pull request.

The live site updates from `main` after a pull request is merged.

## Credits

Made by [Z1STEA](https://github.com/Z1STEA) and [Alwin-arch456](https://github.com/Alwin-arch456).
