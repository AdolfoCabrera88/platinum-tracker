import 'dotenv/config';

let userCounter = 0;
let ipCounter = 1;

export const checkTestDatabase = () => {
    const testDbHost = process.env.TEST_DB_HOST;

    if (!testDbHost) {
        throw new Error('TEST_DB_HOST is not set');
    }

    const actualHost = new URL(process.env.DATABASE_URL).hostname;
    if (actualHost !== testDbHost) throw new Error(
        'DATABASE_URL does not match TEST_DB_HOST. Refusing to run tests.'
    );
    if (NODE_ENV === 'production') throw new Error(
        'NODE_ENV cant be in production.'
    );
};

checkTestDatabase();

export const createTestUser = () => {
    userCounter += 1;

    const randomPart = Math.random()
        .toString(36)
        .slice(2, 10);

    const username = `t_${randomPart}_${userCounter}`;

    return {
        username: username.slice(0, 20),
        email: `${username.slice(0, 20)}@example.com`,
        password: 'TestPass1!'
    };
};

export const getTestIp = () => {
    const ip = `10.0.0.${ipCounter}`;
    ipCounter += 1;

    return ip;
};