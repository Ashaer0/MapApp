import { Router } from 'express';
import {getEvents, getEventTypes, getAdminEvents, createEvent, updateEvent, updateEventCard, deleteEventCard, updateEventStatus, deleteEvent,} from '../controllers/events.controller';
import { requireAdmin } from '../utils/requireAdmin';

export const eventsRoutes = Router();

// Public
eventsRoutes.get('/', getEvents);
eventsRoutes.get('/types', getEventTypes);

// Admin only
eventsRoutes.get('/admin', requireAdmin, getAdminEvents);
eventsRoutes.post('/', requireAdmin, createEvent);
eventsRoutes.put('/:id', requireAdmin, updateEvent); // the map editor: moved / other type / new title…
eventsRoutes.put('/:id/card', requireAdmin, updateEventCard); // the card: title, text, photo, source → "checked"
eventsRoutes.delete('/:id/card', requireAdmin, deleteEventCard); // photo, source and "checked" removed
eventsRoutes.patch('/:id/status', requireAdmin, updateEventStatus);
eventsRoutes.delete('/:id', requireAdmin, deleteEvent);