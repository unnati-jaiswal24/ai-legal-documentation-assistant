import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import { createStudioRouter, createLegalReviewRouter } from './studioRoutes.js';

const appFor=(roles)=>{const app=express();app.use(express.json());const authenticate=(req,res,next)=>{req.user={id:'synthetic',roles};next();};app.use('/api/admin',createStudioRouter({authenticate,db:{}}));app.use('/api/legal-review',createLegalReviewRouter({authenticate,db:{}}));return app;};
test('studio default auth rejects unauthenticated admin and expert routes',async()=>{const app=express();app.use('/api/admin',createStudioRouter());app.use('/api/legal-review',createLegalReviewRouter());assert.equal((await request(app).get('/api/admin/templates')).status,401);assert.equal((await request(app).get('/api/legal-review/queue')).status,401);});
test('CLIENT and LAW_STUDENT cannot author or legally approve material',async()=>{for(const role of ['CLIENT','LAW_STUDENT']){const app=appFor([role]);assert.equal((await request(app).get('/api/admin/templates')).status,403);assert.equal((await request(app).post('/api/legal-review/templates/1/decision')).status,403);}});
test('privileged cookie writes require a trusted Origin; untrusted origins fail even with Bearer',async()=>{const app=appFor(['ADMIN']);assert.equal((await request(app).post('/api/admin/templates').send({documentTypeId:1})).status,403);assert.equal((await request(app).post('/api/admin/templates').set('Origin','https://untrusted.invalid').set('Authorization','Bearer test').send({documentTypeId:1})).status,403);});
