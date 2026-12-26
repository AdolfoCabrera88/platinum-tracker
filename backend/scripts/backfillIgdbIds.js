import 'dotenv/config';
import { prisma } from '../lib/prisma.js';

const games = [
    {
        title: 'It Takes Two',
        igdb_id: 135243
    },
    {
        title: 'Biped',
        igdb_id: 121247
    },
    {
        title: 'Bloodborne',
        igdb_id: 7334
    },
    {
        title: 'Minecraft',
        igdb_id: 135400
    },
    {
        title: 'The Last of Us Remastered',
        igdb_id: 6036
    },
    {
        title: 'God of War',
        igdb_id: 19560
    },
    {
        title: 'Call of Duty: Modern Warfare® 3',
        igdb_id: 979
    },
];

const databaseHost = new URL(process.env.DATABASE_URL).host;

console.log(`database Host: ${databaseHost}`);

for (const game of games) {
    try {
        const result = await prisma.game.updateMany({
            where: {
                    title: game.title
                },
            data: {
                igdb_id: game.igdb_id
            }
        });

    if (result.count === 1) {
            console.log(
                `Updated: ${game.title} → IGDB ${game.igdb_id}`
            );
        } else if (result.count === 0) {
            console.log(
                `Not found: ${game.title}`
            );
        } else {
            console.log(
                `Warning: ${game.title} matched ${result.count} games`
            );
        }
    } catch (err) {
        console.error(
            `Failed: ${game.title} → ${err.message}`
        );
    }
    
    await prisma.$disconnect();
}