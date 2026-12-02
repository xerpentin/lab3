const express = require('express');
const path = require('path');
const { sql, getPool } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.get('/', async (req, res) => {
  try {
    const pool = await getPool();

    const [
      materialsRes,
      jewelersRes,
      productsRes,
      clientsRes,
      salesRes,
      mostExpensiveRes,
      salesReportRes,
      marginReportRes,
      jewelerStatsRes
    ] = await Promise.all([
      pool.request().query('SELECT * FROM dbo.materials ORDER BY material_id'),
      pool.request().query('SELECT * FROM dbo.jewelers ORDER BY jeweler_id'),
      pool.request().query(`
        SELECT p.*, m.name AS material_name, j.last_name AS jeweler_last_name
        FROM dbo.products p
        JOIN dbo.materials m ON p.material_id = m.material_id
        JOIN dbo.jewelers j ON p.jeweler_id = j.jeweler_id
        ORDER BY p.product_id
      `),
      pool.request().query('SELECT * FROM dbo.clients ORDER BY client_id'),
      pool.request().query(`
        SELECT s.*, p.name AS product_name, CONCAT(c.last_name, ' ', c.first_name) AS client_name
        FROM dbo.sales s
        JOIN dbo.products p ON s.product_id = p.product_id
        JOIN dbo.clients c ON s.client_id = c.client_id
        ORDER BY s.sale_id
      `),
      // Most expensive jewelry work
      pool.request().query(`
        SELECT p.product_id, p.name, p.type, m.name AS material, p.weight, p.price
        FROM dbo.products p
        JOIN dbo.materials m ON p.material_id = m.material_id
        WHERE p.price = (SELECT MAX(price) FROM dbo.products)
      `),
      // Query 1 - sales report
      pool.request().query(`
        SELECT s.sale_id,
               CONVERT(VARCHAR(10), s.sale_date, 23) AS sale_date,
               CONCAT(c.last_name, ' ', c.first_name, ' ', ISNULL(c.patronymic, '')) AS buyer,
               c.phone, p.name AS product_name, p.type, m.name AS material, p.price
        FROM dbo.sales s
        JOIN dbo.clients c ON s.client_id = c.client_id
        JOIN dbo.products p ON s.product_id = p.product_id
        JOIN dbo.materials m ON p.material_id = m.material_id
        ORDER BY s.sale_date DESC
      `),
      // Query 2 - Material cost and labor margin
      pool.request().query(`
        SELECT p.name, p.type, m.name AS material, p.weight,
               CAST(p.weight * m.price_per_gram AS DECIMAL(10, 2)) AS raw_material_cost,
               p.price AS retail_price,
               CAST(p.price - (p.weight * m.price_per_gram) AS DECIMAL(10, 2)) AS labor_margin
        FROM dbo.products p
        JOIN dbo.materials m ON p.material_id = m.material_id
        ORDER BY labor_margin DESC
      `),
      // Query 3 - Revenue & output per jeweler
      pool.request().query(`
        SELECT CONCAT(j.last_name, ' ', j.first_name) AS jeweler,
               j.specialization,
               COUNT(p.product_id) AS products_crafted,
               ISNULL(SUM(p.price), 0) AS total_catalog_value
        FROM dbo.jewelers j
        LEFT JOIN dbo.products p ON j.jeweler_id = p.jeweler_id
        GROUP BY j.jeweler_id, j.last_name, j.first_name, j.specialization
        ORDER BY total_catalog_value DESC
      `)
    ]);

    res.render('index', {
      materials: materialsRes.recordset,
      jewelers: jewelersRes.recordset,
      products: productsRes.recordset,
      clients: clientsRes.recordset,
      sales: salesRes.recordset,
      mostExpensive: mostExpensiveRes.recordset,
      salesReport: salesReportRes.recordset,
      marginReport: marginReportRes.recordset,
      jewelerStats: jewelerStatsRes.recordset
    });
  } catch (err) {
    console.error('Azure SQL query error:', err);
    res.status(500).send(`Azure SQL Error: ${err.message}`);
  }
});

// Insert a new product into Azure SQL
app.post('/products', async (req, res) => {
  const { name, type, material_id, jeweler_id, weight, price } = req.body;
  try {
    const pool = await getPool();
    await pool.request()
      .input('name', sql.NVarChar(100), name)
      .input('type', sql.NVarChar(50), type)
      .input('material_id', sql.Int, parseInt(material_id, 10))
      .input('jeweler_id', sql.Int, parseInt(jeweler_id, 10))
      .input('weight', sql.Decimal(8, 2), parseFloat(weight))
      .input('price', sql.Decimal(12, 2), parseFloat(price))
      .query(`
        INSERT INTO dbo.products (name, type, material_id, jeweler_id, weight, price)
        VALUES (@name, @type, @material_id, @jeweler_id, @weight, @price)
      `);
    res.redirect('/');
  } catch (err) {
    res.status(500).send(`Insert Error: ${err.message}`);
  }
});

// Insert a new sale into Azure SQL
app.post('/sales', async (req, res) => {
  const { product_id, client_id, sale_date, notes } = req.body;
  try {
    const pool = await getPool();
    await pool.request()
      .input('product_id', sql.Int, parseInt(product_id, 10))
      .input('client_id', sql.Int, parseInt(client_id, 10))
      .input('sale_date', sql.Date, sale_date || new Date())
      .input('notes', sql.NVarChar(255), notes || null)
      .query(`
        INSERT INTO dbo.sales (product_id, client_id, sale_date, notes)
        VALUES (@product_id, @client_id, @sale_date, @notes)
      `);
    res.redirect('/');
  } catch (err) {
    res.status(500).send(`Insert Error: ${err.message}`);
  }
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});