const path = require('path');
const sql = require('mssql');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const config = {
  user: process.env.AZURE_SQL_USER,
  password: process.env.AZURE_SQL_PASSWORD,
  server: process.env.AZURE_SQL_SERVER,
  database: process.env.AZURE_SQL_DATABASE,
  port: 1433,
  options: {
    encrypt: true, // Required for Azure SQL
    trustServerCertificate: false
  },
  pool: {
    max: 10,
    min: 0,
    idleTimeoutMillis: 30000
  }
};

let poolPromise = null;

function getPool() {
  if (!poolPromise) {
    poolPromise = new sql.ConnectionPool(config)
      .connect()
      .then((pool) => {
        console.log('Connected to Microsoft Azure SQL Database');
        return pool;
      })
      .catch((err) => {
        poolPromise = null;
        console.error('Azure SQL Connection Failed:', err);
        throw err;
      });
  }
  return poolPromise;
}

module.exports = { sql, getPool };