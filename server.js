const net = require('net');
const fs = require('fs');

const chatLogFile = 'chat.log';
const serverLogFile = 'server.log';
const adminPassword = 'supersecretpw'; // change this to whatever you want

let clients = [];
let clientCounter = 0;

// Generic logger with timestamps
function appendLog(file, message) {
  const timestamp = new Date().toISOString();
  fs.appendFile(file, `[${timestamp}] ${message}\n`, (err) => {
    if (err) console.error('Error writing log:', err);
  });
}

const logChat = (msg) => appendLog(chatLogFile, msg);
const logServer = (msg) => appendLog(serverLogFile, msg);

const server = net.createServer((socket) => {
  clientCounter += 1;
  const defaultName = `Guest${clientCounter}`;
  socket.name = defaultName;
  clients.push(socket);

  // Welcome the new client
  socket.write(`Welcome ${socket.name}!\n`);
  logChat(`${socket.name} connected.`);
  broadcast(`${socket.name} has joined the chat.`, socket);

  // Handle incoming data
  socket.on('data', (data) => {
    const raw = data.toString().trim();
    if (!raw) return;

    if (raw.startsWith('/')) {
      // Command
      handleCommand(socket, raw);
    } else {
      // Normal chat message
      const fullMessage = `${socket.name}: ${raw}`;
      broadcast(fullMessage, socket);
      logChat(fullMessage);
    }
  });

  socket.on('end', () => {
    removeClient(socket);
  });

  socket.on('error', (err) => {
    // Optionally log the error
    logServer(`Socket error from ${socket.name}: ${err.message}`);
    removeClient(socket);
  });
});

// Remove client and announce
function removeClient(socket) {
  if (!clients.includes(socket)) return; // already removed
  clients = clients.filter((c) => c !== socket);
  const msg = `${socket.name} has left the chat.`;
  broadcast(msg, socket);
  logChat(msg);
}

// Broadcast message to all except sender (if provided)
function broadcast(message, sender = null) {
  clients.forEach((client) => {
    if (client !== sender) {
      client.write(message + '\n');
    }
  });
}

// Helper to find client by username
function findClientByName(name) {
  return clients.find((c) => c.name === name);
}

// Handle commands
function handleCommand(socket, raw) {
  const [command, ...rest] = raw.split(' ');

  switch (command) {
    case '/w':
      handleWhisper(socket, rest);
      break;
    case '/username':
      handleUsernameChange(socket, rest);
      break;
    case '/kick':
      handleKick(socket, rest);
      break;
    case '/clientlist':
      handleClientList(socket);
      break;
    default:
      socket.write('Unknown command.\n');
      logServer(`Unknown command from ${socket.name}: ${raw}`);
  }
}

// /w <username> <message>
function handleWhisper(socket, args) {
  if (args.length < 2) {
    const err = 'Usage: /w <username> <message>';
    socket.write(err + '\n');
    logServer(`Whisper error (bad args) from ${socket.name}: ${err}`);
    return;
  }

  const targetName = args[0];
  const message = args.slice(1).join(' ').trim();

  if (!message) {
    const err = 'Whisper message cannot be empty.';
    socket.write(err + '\n');
    logServer(`Whisper error (empty msg) from ${socket.name}`);
    return;
  }

  if (targetName === socket.name) {
    const err = 'You cannot whisper to yourself.';
    socket.write(err + '\n');
    logServer(`Whisper error (self) from ${socket.name}`);
    return;
  }

  const targetClient = findClientByName(targetName);
  if (!targetClient) {
    const err = `User "${targetName}" not found.`;
    socket.write(err + '\n');
    logServer(`Whisper error (no such user) from ${socket.name}: ${err}`);
    return;
  }

  const formatted = `(whisper) ${socket.name}: ${message}`;
  targetClient.write(formatted + '\n');
  socket.write(`(to ${targetName}) ${message}\n`);

  logServer(`Whisper ${socket.name} -> ${targetName}: ${message}`);
}

// /username <newName>
function handleUsernameChange(socket, args) {
  if (args.length !== 1) {
    const err = 'Usage: /username <newName>';
    socket.write(err + '\n');
    logServer(`Username change error (bad args) from ${socket.name}: ${err}`);
    return;
  }

  const newName = args[0].trim();
  const oldName = socket.name;

  if (!newName) {
    const err = 'Username cannot be empty.';
    socket.write(err + '\n');
    logServer(`Username change error (empty) from ${oldName}`);
    return;
  }

  if (newName === oldName) {
    const err = 'New username must be different from the old username.';
    socket.write(err + '\n');
    logServer(`Username change error (same name) from ${oldName}`);
    return;
  }

  if (findClientByName(newName)) {
    const err = `Username "${newName}" is already in use.`;
    socket.write(err + '\n');
    logServer(`Username change error (in use) from ${oldName}: wanted ${newName}`);
    return;
  }

  socket.name = newName;

  // Inform others
  broadcast(`${oldName} is now known as ${newName}`, socket);
  // Inform the user
  socket.write(`Your username has been successfully changed to ${newName}.\n`);

  logServer(`Username changed: ${oldName} -> ${newName}`);
  logChat(`Username changed: ${oldName} -> ${newName}`);
}

// /kick <username> <adminPassword>
function handleKick(socket, args) {
  if (args.length !== 2) {
    const err = 'Usage: /kick <username> <adminPassword>';
    socket.write(err + '\n');
    logServer(`Kick error (bad args) from ${socket.name}: ${err}`);
    return;
  }

  const [targetName, suppliedPassword] = args;

  if (suppliedPassword !== adminPassword) {
    const err = 'Invalid admin password.';
    socket.write(err + '\n');
    logServer(`Kick error (bad password) from ${socket.name} targeting ${targetName}`);
    return;
  }

  if (targetName === socket.name) {
    const err = 'You cannot kick yourself.';
    socket.write(err + '\n');
    logServer(`Kick error (self) from ${socket.name}`);
    return;
  }

  const targetClient = findClientByName(targetName);
  if (!targetClient) {
    const err = `User "${targetName}" not found.`;
    socket.write(err + '\n');
    logServer(`Kick error (no such user) from ${socket.name}: ${err}`);
    return;
  }

  // Inform the kicked user privately
  targetClient.write('You have been kicked from the chat by an admin.\n');
  logServer(`Kick success: ${socket.name} kicked ${targetName}`);

  // This will trigger removeClient via 'end'
  targetClient.end();
}

// /clientlist
function handleClientList(socket) {
  const names = clients.map((c) => c.name).join(', ');
  const msg = `Connected clients: ${names || '(none)'}`;
  socket.write(msg + '\n');
  logServer(`Client list requested by ${socket.name}: ${msg}`);
}

server.listen(5000, () => {
  console.log('Server running on port 5000');
  logServer('Server started on port 5000');
});
