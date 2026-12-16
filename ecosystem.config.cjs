/**
 * PM2 process file for snedkerguiden.dk
 * Load secrets from env file: pm2 start ecosystem.config.cjs --env production
 * and set env_file via server init or `pm2 set` / wrapper script on the host.
 */
module.exports = {
  apps: [
    {
      name: 'snedkerguiden',
      script: 'src/server.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'development',
        PORT: 3000,
      },
      env_production: {
        NODE_ENV: 'production',
        PORT: 3000,
      },
    },
  ],
};