
const BASE_URL = 'http://localhost:3000';

const credentials = {
  email: 'singlelogin@example.com',
  password: 'Test@12345',
};

let passed = 0;
let failed = 0;

async function request(endpoint, body) {
  const response = await fetch(`${BASE_URL}/auth/${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const data = await response.json();

  return {
    status: response.status,
    data,
  };
}

function assert(condition, testName) {
  if (condition) {
    passed++;
    console.log(`✅ PASS: ${testName}`);
  } else {
    failed++;
    console.log(`❌ FAIL: ${testName}`);
    throw new Error(`Test failed: ${testName}`);
  }
}

function isSuccess(status) {
  return status >= 200 && status < 300;
}

async function runTests() {
  console.log('\n--- Authentication Integration Tests ---\n');

  // Test 1: Initial login
  const login = await request('login', credentials);

  assert(
    isSuccess(login.status) && !!login.data.refreshToken,
    'Initial login'
  );

  const tokenA = login.data.refreshToken;

  // Test 2: Refresh token A
  const refreshA = await request('refresh', {
    refreshToken: tokenA,
  });

  assert(
    isSuccess(refreshA.status) &&
    !!refreshA.data.refreshToken &&
    refreshA.data.refreshToken !== tokenA,
    'Refresh token A and generate token B'
  );

  const tokenB = refreshA.data.refreshToken;

  // Test 3: Reuse old token A
  const reuseA = await request('refresh', {
    refreshToken: tokenA,
  });

  assert(
    reuseA.status === 401,
    'Reject reused refresh token A'
  );

  // Test 4: Refresh token B
  const refreshB = await request('refresh', {
    refreshToken: tokenB,
  });

  assert(
    isSuccess(refreshB.status) &&
    !!refreshB.data.refreshToken &&
    refreshB.data.refreshToken !== tokenB,
    'Refresh token B and generate token C'
  );

  const tokenC = refreshB.data.refreshToken;

  // Test 5: Duplicate login
  const duplicate = await request('login', credentials);

  assert(
    duplicate.status === 409,
    'Reject duplicate login'
  );

  // Test 6: Logout
  const logout = await request('logout', {
    refreshToken: tokenC,
  });

  assert(
    isSuccess(logout.status),
    'Logout using token C'
  );

  // Test 7: Refresh after logout
  const refreshAfterLogout = await request('refresh', {
    refreshToken: tokenC,
  });

  assert(
    refreshAfterLogout.status === 401,
    'Reject refresh after logout'
  );
}

async function main() {
  const startTime = Date.now();

  try {
    await runTests();
  } catch (error) {
    console.error(`\nError: ${error.message}`);
    process.exitCode = 1;
  } finally {
    if (failed > 0) {
      process.exitCode = 1;
    }
    console.log('\n-----------------------------');
    console.log(`Total tests : 7`);
    console.log(`Passed      : ${passed}`);
    console.log(`Failed      : ${failed}`);
    console.log(`Skipped     : ${7 - passed - failed}`);
    console.log(`Duration    : ${Date.now() - startTime}ms`);
    console.log('-----------------------------');
  }
}

main().catch((error) => {
  console.error('Unexpected script failure:', error);
  process.exitCode = 1;
});
