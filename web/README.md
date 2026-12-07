# Website

Two pages: `index.html` introduces the project and `dashboards.html` has all four dashboards. Double-click `index.html` to start. The Interactive views work without internet.

- **Add a Tableau dashboard:** publish it to Tableau Public, then paste its address into `dashboards.js`.
- **Update the numbers:** run `python web/refresh.py` (needs `SUPABASE_DB_URL` in `.env`). It uses the SQL inside `tableau/etf_analysis.twb`, so the site matches Tableau.
