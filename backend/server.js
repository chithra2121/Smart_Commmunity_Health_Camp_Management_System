
const express = require('express')
const cors = require('cors')
const pool = require('./db')
require('dotenv').config()

const app = express()

app.use(cors())
app.use(express.json())

app.get('/', (req, res) => {
  res.send('Medicine Inventory Backend is Running!')
})

app.get('/api/test-db', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW()')

    res.json({
      message: 'PostgreSQL Connected Successfully!',
      time: result.rows[0].now
    })
  } catch (error) {
    console.log(error.message)
    res.status(500).json({
      message: 'Database connection failed'
    })
  }
})

app.get('/api/medicines', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM medicines ORDER BY id'
    )
    res.json(result.rows)
  } catch (error) {
    console.log(error.message)
    res.status(500).json({ error: 'Failed to fetch medicines' })
  }
})

const PORT = process.env.PORT || 5000

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`)
})
