const path = require("path");

const projectRoot = __dirname;

module.exports = {
  apps: [
    {
      name: "nln-inventory-api",
      script: "index.js",
      cwd: path.join(projectRoot, "backend"),
      interpreter: process.execPath,
      watch: false,
      env: {
        NODE_ENV: "production",
      },
    },
    {
      name: "nln-inventory-web",
      script: path.join(projectRoot, "frontend", "node_modules", "vite", "bin", "vite.js"),
      args: "--host 0.0.0.0 --port 5000 --strictPort",
      cwd: path.join(projectRoot, "frontend"),
      interpreter: process.execPath,
      watch: false,
      env: {
        NODE_ENV: "development",
      },
    },
  ],
};