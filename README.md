# Roam

[Open the expense planner](https://jonkohzy.github.io/expense-tracker/)

Roam is a static travel expense planner. Filter expenses by trip, category, date, or text and the overview, chart, and export will use those same filters. Set optional trip budgets under **Trips**.

## Getting started

1. Select **Sample data** to start with an empty planner. Saving your first new trip or expense also clears the examples.
2. Choose your home currency from the header. The default is SGD.
3. Create a trip or add an expense directly. For a foreign amount, enter how much one unit buys in the home currency, or use **Get latest** for a reference rate.
4. Select **Swap** beside the exchange rate to enter it in the other direction. For example, if 1 SGD buys 1,000 KRW, enter 1000 under **1 SGD in KRW**. On the **Exchange rates** page, **Reverse rate** flips a saved quote without changing the underlying conversion.
5. Use **Exchange rates** to change suggested rates for future entries. Each saved expense keeps its own rate. Changing home currency converts existing rates and budgets at the multiplier you supply. Expenses already in the new home currency use their original amounts.

## Storage and spreadsheets

Records stay in local storage in the current browser profile. They do not sync between devices. Clearing site data removes the records. A private browsing session can discard data when closed. Keep copies of important expenses.

**Export** downloads the filtered rows. **Settings → Import or export CSV → Export all** downloads all expense rows. CSV files include original amounts, currency codes, rates, category names and trip names. They omit budget settings, saved rate presets, destination flags and category styling.

To bring in a spreadsheet, save a copy as comma-separated UTF-8 CSV. Download the template in **Settings → Import or export CSV** or use these columns.

```csv
Description,Date,Category,Trip,Amount,Currency,Rate,Base
Train ticket,2026-01-10,Transport,Japan,1500,JPY,0.0086,SGD
```

Description, Date (YYYY-MM-DD) and Amount are required. Use positive amounts and a decimal point. Missing currency defaults to the current home currency. Foreign amounts need a positive Rate. If Base is present, it must match the home currency. The import creates missing categories and trips by name and appends rows, including duplicates. Review the preview before importing.

Fonts, illustrations and scripts are served locally. The optional rate lookup sends a currency pair to [Frankfurter](https://frankfurter.dev/). Transaction details are excluded from the request.

## Development

Serve the repository root over HTTP with `python3 -m http.server 8080 --bind 127.0.0.1` and open [localhost](http://127.0.0.1:8080). Run the model tests with `node --test model.test.mjs` on Node 22 or newer. GitHub Pages serves the root of the main branch directly.

Bundled assets include [DM Sans](assets/DM-Sans-LICENSE.txt) and [Lucide icons](assets/Lucide-LICENSE.txt).
