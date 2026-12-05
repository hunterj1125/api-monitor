#!/usr/bin/env node
'use strict';

const runner = require('../src/runner.js');

runner.run({ report: process.argv.slice(2).includes('--report') })
  .then(code => { process.exitCode = code; })
  .catch(() => {
    console.error('Unable to complete monitoring run');
    process.exitCode = 2;
  });
