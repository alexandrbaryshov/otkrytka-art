import express from 'express';
import { staffAuth } from './staff-auth.mjs';
import { listings, setListing } from './catalog.mjs';

export const publisher = express.Router();
const auth = staffAuth('publisher');
publisher.post('/login', auth.login);
publisher.use(auth.session);
publisher.post('/logout', auth.logout);
publisher.get('/designs', async (_req, res) => res.json(await listings()));
publisher.patch('/designs/:id', async (req, res) => {
  const { edition, revision } = req.body;
  res.json(await setListing(req.params.id, edition, revision));
});
