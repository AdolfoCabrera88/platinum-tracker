import 'dotenv/config';

const clientId = process.env.TWITCH_CLIENT_ID;
const clientSecret = process.env.TWITCH_CLIENT_SECRET;

if (!clientId || !clientSecret) {
    console.error('Twitch client ID and secret must be set.');
    process.exit(1);
}

async function getAccessToken() {
    const params = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'client_credentials'
    });

    const response = await fetch(
        `https://id.twitch.tv/oauth2/token`
        , {
            method: 'POST',
            body: params
        }
    );

    if (!response.ok) {
        const errorText = await response.text();

        console.error(
            `Failed to get IGDB access token (${response.status}): ${errorText}`
        );
        process.exit(1);
    }

    const data = await response.json();

    if (!data.access_token) {
        console.error(
            'IGDB authentication succeeded, but no access token was returned.'
        );
        process.exit(1);
    }

    return data.access_token;
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function escapeSearchTerm(term) {
    return term.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function buildQuery(searchTerm) {
    const escapedTerm = escapeSearchTerm(searchTerm);

    return `
        search "${escapedTerm}";
        fields name,first_release_date,platforms.name,cover.image_id;
        where platforms = (9,48,167);
        limit 10;
    `;
}

async function searchGames(accessToken, searchTerm) {
    const query = buildQuery(searchTerm);

    const response = await fetch(
        'https://api.igdb.com/v4/games',
        {
            method: 'POST',
            headers: {
                'Client-ID': clientId,
                'Authorization': `Bearer ${accessToken}`,
                'Accept': 'application/json'
            },
            body: query
        }
    );

    if (!response.ok) {
        const errorText = await response.text();

        console.error(
            `IGDB request failed (${response.status}): ${errorText}`
        );

        process.exit(1);
    }

    return response.json();
}

function printResults(games) {
    if (games.length === 0) {
        console.log('No games found.');
        return;
    }

    for (const game of games) {
        const releaseYear = game.first_release_date
            ? new Date(game.first_release_date * 1000).getUTCFullYear()
            : 'Unknown';

        const platforms = game.platforms
            ?.map(platform => platform.name)
            .join(', ') || 'Unknown';

        console.log(`ID: ${game.id}`);
        console.log(`Name: ${game.name}`);
        console.log(`Release year: ${releaseYear}`);
        console.log(`Platforms: ${platforms}`);
        console.log('--------------------');
    }
}

async function main() {
    const searchTerm = process.argv.slice(2).join(' ').trim();

    if (!searchTerm) {
        console.error(
            'Usage: npm run igdb:search -- "game title"'
        );
        process.exit(1);
    }

    const accessToken = await getAccessToken();

    const games = await searchGames(
        accessToken,
        searchTerm
    );

    printResults(games);
}

main().catch(err => {
    console.error('Unexpected error:', err.message);
    process.exit(1);
});