
const BASE_URL = 'http://localhost:3000';

const credentials = {
    email: 'singlelogin@example.com',
    password: 'Test@12345',
};

const CONCURRENCY = 10;

async function request(endpoint, body) {
    const response = await fetch(
        `${BASE_URL}/auth/${endpoint}`,
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
        },
    );

    return {
        status: response.status,
        data: await response.json(),
    };
}

function isSuccess(status) {
    return status >= 200 && status < 300;
}

function assert(condition, message) {
    if (!condition) {
        throw new Error(message);
    }

    console.log(`✅ PASS: ${message}`);
}

async function run() {
    console.log('\n--- Concurrent Login Test ---\n');

    const startTime = Date.now();

    const loginResults = await Promise.all(
        Array.from({ length: CONCURRENCY }, () =>
            request('login', credentials),
        ),
    );

    console.table(
        loginResults.map((result, index) => ({
            request: index + 1,
            status: result.status,
            result: isSuccess(result.status)
                ? 'SUCCESS'
                : 'REJECTED',
        })),
    );

    const successful = loginResults.filter(
        (r) => isSuccess(r.status),
    );

    const rejected = loginResults.filter(
        (r) => r.status === 409,
    );

    assert(
        successful.length === 1,
        'Exactly one successful login',
    );

    assert(
        rejected.length === CONCURRENCY - 1,
        'All other logins rejected with 409',
    );

    const refreshToken = successful[0].data.refreshToken;

    console.log('\n--- Concurrent Refresh Test ---\n');

    const refreshResults = await Promise.all(
        Array.from({ length: CONCURRENCY }, () =>
            request('refresh', { refreshToken }),
        ),
    );

    console.table(
        refreshResults.map((result, index) => ({
            request: index + 1,
            status: result.status,
            result: isSuccess(result.status)
                ? 'SUCCESS'
                : 'REJECTED',
        })),
    );

    const refreshed = refreshResults.filter(
        (r) => isSuccess(r.status),
    );

    const refreshRejected = refreshResults.filter(
        (r) => r.status === 401,
    );

    assert(
        refreshed.length === 1,
        'Exactly one successful token rotation',
    );

    assert(
        refreshRejected.length === CONCURRENCY - 1,
        'All other refresh requests rejected with 401',
    );

    // Cleanup
    const logout = await request('logout', {
        refreshToken: refreshed[0].data.refreshToken,
    });

    assert(
        isSuccess(logout.status),
        'Test session cleaned up successfully',
    );

    console.log('\nAll concurrency tests passed.');
    console.log(`Duration: ${Date.now() - startTime}ms`);
}

run().catch((error) => {
    console.error('❌ FAILED:', error.message);
    process.exitCode = 1;
});
