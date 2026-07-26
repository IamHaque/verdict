const express = require('express');
const path = require('path');
const db = require('./db/index.js');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const apiRoutes = require('./routes/api.js')(db);
app.use('/api', apiRoutes);

app.listen(PORT, async () => {
  try {
    await db.init();
    console.log(`Verdict server listening on port ${PORT}`);
  } catch (err) {
    console.error('Failed to initialize database:', err.message);
    process.exit(1);
  }
});
