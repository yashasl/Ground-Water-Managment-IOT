const bcrypt = require('bcrypt');

const password = process.argv[2];

if (!password) {
  console.error('Usage: node scripts/generatePasswordHash.js "YourPassword"');
  process.exit(1);
}

if (password.length < 8) {
  console.error('Use a password of at least 8 characters.');
  process.exit(1);
}

bcrypt
  .hash(password, 10)
  .then((hash) => {
    console.log(hash);
  })
  .catch((error) => {
    console.error('Failed to generate password hash:', error.message);
    process.exit(1);
  });
