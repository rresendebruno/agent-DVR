const fs = require('fs');
const path = require('path');
const low = require('lowdb');
const FileSync = require('lowdb/adapters/FileSync');
const config = require('./config');

fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });

const adapter = new FileSync(config.dbFile);
const db = low(adapter);

db.defaults({ dvrs: [], cameras: [], panels: [], vehicleOverrides: [], mapPoints: [] }).write();

module.exports = db;
