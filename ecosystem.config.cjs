// PM2 process file for the EC2 server:  pm2 startOrReload ecosystem.config.cjs --update-env
module.exports = {
  apps: [
    {
      name: 'vfi-pulse',
      cwd: __dirname + '/server',
      script: 'dist/index.js',
      // One instance: Socket.IO rooms and the due-date job live in this process.
      instances: 1,
      exec_mode: 'fork',
      env: { NODE_ENV: 'production' },
      max_memory_restart: '600M',
      kill_timeout: 8000,
      time: true,
      out_file: __dirname + '/logs/out.log',
      error_file: __dirname + '/logs/error.log',
    },
  ],
};
