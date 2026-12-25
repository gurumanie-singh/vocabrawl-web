// The Firebase project that online rooms go through. None of this is secret: it only says where the
// rooms are. `database.rules.json` decides who may read and write what.

export const DATABASE = 'https://vocabrawl-71b20-default-rtdb.asia-southeast1.firebasedatabase.app';
const KEY = 'AIzaSyA5xbwTg47IYhbebHLp7b4AqnYq3EOQSyQ';
export const SIGN_UP = `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`;
export const RENEW = `https://securetoken.googleapis.com/v1/token?key=${KEY}`;

/** What the pages have to be allowed to reach. Firebase may pass a page on to another machine in the same place. */
export const SERVERS = [`https://*.${new URL(DATABASE).hostname.replace(/^[^.]+\./, '')}`, new URL(SIGN_UP).origin, new URL(RENEW).origin];
