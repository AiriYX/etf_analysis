# Website

Plain HTML, CSS and JavaScript. No build step. Run `python web/server.py` and open `localhost:8000`. Opening `index.html` directly also works, except for Ask AI.

| Path | What it is |
|---|---|
| `index.html` | Home |
| `dashboards.html` | Explore: five questions as folder tabs, each with an interactive chart and its Tableau version |
| `forecast.html` | Machine learning forecast: run 1,000 simulated futures to 2031, and see how accurate the model was |
| `ask.html` | Ask AI: questions answered by Gemini from our results |
| `css/style.css` | All styles (deck theme: navy, violet, lavender, Space Grotesk and Inter) |
| `js/core.js` | Shared helpers: element builders, number formats, tooltip |
| `js/components.js` | Reusable UI: site header, segmented buttons, amount box, stat cards, Tableau embed |
| `js/charts.js` | Axes, hover line, line chart and range chart |
| `js/simulator.js` | The 1,000 simulated futures on the forecast page |
| `js/pages/` | One script per page: `home.js`, `explore.js`, `forecast.js`, `ask.js` |
| `server.py` | Serves the site and passes questions to the assistant, keeping the key out of the browser |
| `assistant.py` | Gemini's instructions and the lookups it can run |
| `common.py` | Database connection and data files shared by the scripts |
| `data/market.js` | Made by `refresh.py` from the database. Do not edit |
| `data/forecast.js` | Made by `forecast.py` (the VIX nearest-neighbor model). Do not edit |
| `data/dashboards.js` | Tableau Public links for each dashboard |

- **Add a page to the nav:** add it to `PAGES` in `js/components.js`.
- **Add or change a Tableau dashboard:** publish it to Tableau Public, then paste its address into `data/dashboards.js`.
- **Update the numbers:** `python web/refresh.py` (needs `SUPABASE_DB_URL` in `.env`). It uses the SQL inside `tableau/etf_analysis.twb`, so the site and Tableau agree.
- **Update the forecast:** `python web/forecast.py`. It retrains and re-tests the model and writes `data/forecast.js`.
