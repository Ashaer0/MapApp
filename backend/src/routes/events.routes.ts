import { Router } from 'express';
import {getEvents, getEventTypes, getAdminEvents, createEvent, updateEvent, updateEventCard, deleteEventCard, updateEventStatus, deleteEvent,} from '../controllers/events.controller';
import { requireEditor } from '../utils/requireAdmin';

export const eventsRoutes = Router();

// Public
eventsRoutes.get('/', getEvents);
eventsRoutes.get('/types', getEventTypes);

// Admin only
eventsRoutes.get('/admin', requireEditor, getAdminEvents);
eventsRoutes.post('/', requireEditor, createEvent);
eventsRoutes.put('/:id', requireEditor, updateEvent); // the map editor: moved / other type / new title…
eventsRoutes.put('/:id/card', requireEditor, updateEventCard); // the card: title, text, photo, source → "checked"
eventsRoutes.delete('/:id/card', requireEditor, deleteEventCard); // photo, source and "checked" removed
eventsRoutes.patch('/:id/status', requireEditor, updateEventStatus);
eventsRoutes.delete('/:id', requireEditor, deleteEvent);