import type { FastifyPluginAsync } from 'fastify';
import analysisRoutes from './analysis';
import authRoutes from './auth';
import explorerRoutes from './explorer';
import exportRoutes from './export';
import gridRoutes from './grid';
import healthRoutes from './health';
import historyRoutes from './history';
import queryRoutes from './query';
import snippetsRoutes from './snippets';
import transactionRoutes from './transaction';

const routes: FastifyPluginAsync = async (fastify) => {
  await fastify.register(healthRoutes);
  await fastify.register(authRoutes);
  await fastify.register(queryRoutes);
  await fastify.register(transactionRoutes);
  await fastify.register(explorerRoutes);
  await fastify.register(gridRoutes);
  await fastify.register(historyRoutes);
  await fastify.register(snippetsRoutes);
  await fastify.register(exportRoutes);
  await fastify.register(analysisRoutes);
};

export default routes;
