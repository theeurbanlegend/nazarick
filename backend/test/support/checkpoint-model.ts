// The app reads its configuration when its modules load, so a suite for the
// checkpoint model imports this before anything else.
process.env.CHAIN_MODEL = 'checkpoints';
