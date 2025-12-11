const net = require('net');
const readline = require('readline');

// Connect to server
const client = net.createConnection({ port: 5000 }, () => {
  console.log('Connected to server.');
});

// Log messages from server
client.on('data', (data) => {
  console.log(data.toString().trim());
});

// Handle disconnection
client.on('end', () => {
  console.log('Disconnected from server.');
});

// Handle stdin (keyboard input)
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

rl.on('line', (line) => {
  client.write(line);
});