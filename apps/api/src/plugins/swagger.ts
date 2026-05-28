import type { FastifyPluginAsync } from "fastify";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";

const swaggerPlugin: FastifyPluginAsync = async (server) => {
  await server.register(swagger, {
    openapi: {
      info: {
        title: "PulseBoard API",
        description: "Real-time AI agent monitoring — trace ingestion, querying, and health.",
        version: "1.0.0",
      },
      tags: [
        { name: "traces", description: "Trace ingestion and cursor-paginated querying" },
        { name: "system", description: "Health, readiness, and metrics" },
      ],
    },
  });

  await server.register(swaggerUi, {
    routePrefix: "/docs",
    uiConfig: { docExpansion: "list", deepLinking: false },
  });
};

export default swaggerPlugin;
