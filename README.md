# Midnight Royale — Multiplayer Blackjack

A private-room, 1–4 player Blackjack tournament. Every player starts with 10,000 virtual chips. Each tournament has 10 rounds, a 100–2,500 chip bet range, Hit / Stand / Double Down, dealer stands on 17, Blackjack pays 3:2, and a final profit/loss leaderboard.

## Run locally

1. Install Node.js 18 or newer.
2. Open a terminal in this folder.
3. Run `npm install`
4. Run `npm start`
5. Visit http://localhost:3000

For friends on the same Wi-Fi, share your computer's local network IP with port 3000 (for example `http://192.168.1.5:3000`). For friends in different locations, deploy this Node app to a host that supports persistent WebSocket connections (Render, Railway, Fly.io, etc.) and share the public URL. All players use the same deployed URL and room code.

## Game flow

- Host chooses 1, 2, 3, or 4 seats.
- Host shares the generated six-character room code.
- The game can start only when all seats are occupied.
- Every round, all players place a bet before cards are dealt.
- Players act in seat order. Dealer draws until 17 or higher.
- After round 10, the leaderboard ranks players by final bankroll and shows profit/loss and W-L-P.

## Notes

- All chips are fictional and have no cash value.
- The server is authoritative for cards, turns, bets, and payouts.
- This starter app keeps rooms in server memory. Restarting the server ends active tables. For production use, add reconnection tokens, persistent storage, rate limits, and deployment-level HTTPS.
