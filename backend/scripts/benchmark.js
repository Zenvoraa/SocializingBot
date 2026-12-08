'use strict';

process.env.RATE_LIMIT_MAX_REQUESTS = '5000';

const http = require('http');
const mongoose = require('mongoose');
const { createApp } = require('../src/app');
const { seedDefaults } = require('../src/services/seed.service');
const { env } = require('../src/config/env');

const TEST_DB_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/datingbot_test';

function percentile(sortedArr, p) {
  if (!sortedArr.length) return 0;
  const idx = Math.min(sortedArr.length - 1, Math.ceil((p / 100) * sortedArr.length) - 1);
  return sortedArr[idx];
}

function sendHttpRequest({ port, path, method = 'GET', headers = {}, body = null }) {
  return new Promise((resolve) => {
    const started = process.hrtime.bigint();
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method,
        headers,
      },
      (res) => {
        res.on('data', () => {});
        res.on('end', () => {
          const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
          resolve({ status: res.statusCode, durationMs });
        });
      }
    );
    req.on('error', () => {
      const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
      resolve({ status: 0, durationMs });
    });
    if (body) req.write(body);
    req.end();
  });
}

async function runBenchmarkSuite({ name, concurrency, totalRequests, makeRequest }) {
  const latencies = [];
  let errors = 0;
  let completed = 0;
  const startAll = process.hrtime.bigint();

  async function worker() {
    while (true) {
      const idx = completed;
      completed += 1;
      if (idx >= totalRequests) break;
      const res = await makeRequest();
      latencies.push(res.durationMs);
      if (res.status < 200 || res.status >= 400) errors += 1;
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const totalSec = Number(process.hrtime.bigint() - startAll) / 1e9;
  latencies.sort((a, b) => a - b);

  const avg = latencies.reduce((s, v) => s + v, 0) / Math.max(1, latencies.length);
  return {
    name,
    concurrency,
    totalRequests,
    durationSec: Number(totalSec.toFixed(3)),
    rps: Number((totalRequests / Math.max(0.001, totalSec)).toFixed(1)),
    avgMs: Number(avg.toFixed(2)),
    p95Ms: Number(percentile(latencies, 95).toFixed(2)),
    p99Ms: Number(percentile(latencies, 99).toFixed(2)),
    errorRatePercent: Number(((errors / totalRequests) * 100).toFixed(2)),
  };
}

async function main() {
  await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 5000 });
  await seedDefaults();

  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  // Authenticate once as seeded admin to benchmark authenticated Admin API
  const loginPayload = JSON.stringify({
    email: env.adminSeed.email,
    password: env.adminSeed.password,
  });
  let token = '';
  await new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: '/api/v1/auth/login',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(loginPayload),
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          const parsed = JSON.parse(raw);
          token = parsed.data?.accessToken || '';
          resolve();
        });
      }
    );
    req.on('error', reject);
    req.write(loginPayload);
    req.end();
  });

  const results = [];
  results.push(
    await runBenchmarkSuite({
      name: 'GET /api/v1/health/live',
      concurrency: 20,
      totalRequests: 200,
      makeRequest: () => sendHttpRequest({ port, path: '/api/v1/health/live' }),
    })
  );

  results.push(
    await runBenchmarkSuite({
      name: 'GET /api/v1/admin/overview (DB aggregations)',
      concurrency: 10,
      totalRequests: 100,
      makeRequest: () =>
        sendHttpRequest({
          port,
          path: '/api/v1/admin/overview',
          headers: { Authorization: `Bearer ${token}` },
        }),
    })
  );

  const mem = process.memoryUsage();
  console.log(
    JSON.stringify(
      {
        environment: {
          node: process.version,
          platform: process.platform,
          cpuCount: require('os').cpus().length,
        },
        memoryMb: {
          rss: Math.round(mem.rss / 1048576),
          heapUsed: Math.round(mem.heapUsed / 1048576),
        },
        benchmarks: results,
      },
      null,
      2
    )
  );

  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
