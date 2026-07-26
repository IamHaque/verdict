require('dotenv').config();

const express = require('express');
const path = require('path');
const fs = require('fs');
const db = require('./db/index.js');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const apiRoutes = require('./routes/api.js')(db);
app.use('/api', apiRoutes);

const adminRoutes = require('./routes/admin.js')(db);
app.use('/api/admin', adminRoutes);

app.get('/admin/:token', (req, res) => {
  if (req.params.token !== process.env.ADMIN_SECRET) {
    return res.status(404).send('Not Found');
  }
  const adminHtml = fs.readFileSync(path.join(__dirname, 'views', 'admin.html'), 'utf8');
  const injected = adminHtml.replace(
    '</head>',
    `<script>window.ADMIN_TOKEN = '${process.env.ADMIN_SECRET}';</script></head>`
  );
  res.send(injected);
});

app.listen(PORT, async () => {
  try {
    await db.init();
    console.log(`Verdict server listening on port ${PORT}`);
  } catch (err) {
    console.error('Failed to initialize database:', err.message);
    process.exit(1);
  }
});
