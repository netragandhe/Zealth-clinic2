require('dotenv').config()
const http = require('http')
const app = require('./app')
const prisma = require('./config/db')
const { initSocket } = require('./config/socket')

const PORT = process.env.PORT || 5000

async function startServer() {
  try {
    // Verify database connection
    await prisma.$connect()
    console.log('✅ Connected to MySQL Database successfully!')

    const server = http.createServer(app)

    // Initialize Socket.io real-time engine
    const io = initSocket(server)

    let shuttingDown = false
    const shutdown = async (signal, exitCode = 0) => {
      if (shuttingDown) return
      shuttingDown = true
      console.log(`\n🛑 Received ${signal}, closing server on port ${PORT}...`)

      // Safety timer so keep-alive/WS handles can never hold port 5000 open during nodemon restart
      const forceTimer = setTimeout(() => {
        if (signal === 'SIGUSR2') {
          process.kill(process.pid, 'SIGUSR2')
        } else {
          process.exit(exitCode)
        }
      }, 1500)
      forceTimer.unref()

      try {
        if (io && typeof io.close === 'function') {
          await new Promise((resolve) => io.close(() => resolve()))
        }
        if (typeof server.closeAllConnections === 'function') {
          server.closeAllConnections()
        }
        if (server.listening) {
          await new Promise((resolve) => server.close(() => resolve()))
        }
        await prisma.$disconnect().catch(() => {})
      } finally {
        clearTimeout(forceTimer)
        if (signal === 'SIGUSR2') {
          process.kill(process.pid, 'SIGUSR2')
        } else {
          process.exit(exitCode)
        }
      }
    }

    process.once('SIGINT', () => shutdown('SIGINT', 0))
    process.once('SIGTERM', () => shutdown('SIGTERM', 0))
    process.once('SIGUSR2', () => shutdown('SIGUSR2', 0))

    server.listen(PORT, () => {
      console.log(`🚀 ZHealth OS Backend Server running on port ${PORT}`)
      console.log(`⚡ WebSocket Server active on ws://localhost:${PORT}`)
      console.log(`📡 Environment: ${process.env.NODE_ENV || 'development'}`)
    })

    server.on('error', async (err) => {
      if (err.code === 'EADDRINUSE') {
        console.error(`❌ Error: Port ${PORT} is already in use by another process.`)
        console.error(`👉 Check which process is using port ${PORT}: netstat -ano | findstr :${PORT}`)
        console.error(`👉 Close it with: taskkill /PID <PID> /F  (or change PORT in zhealthos-backend/.env)`)
      } else {
        console.error('❌ Server error:', err)
      }
      await prisma.$disconnect().catch(() => {})
      process.exit(1)
    })
  } catch (error) {
    console.error('❌ Failed to connect to MySQL database:', error)
    process.exit(1)
  }
}

startServer()
