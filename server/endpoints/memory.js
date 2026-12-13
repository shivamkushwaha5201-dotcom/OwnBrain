const { Memory } = require("../models/memory");
const { SystemSettings } = require("../models/systemSettings");
const { userFromSession, reqBody } = require("../utils/http");
const { validatedRequest } = require("../utils/middleware/validatedRequest");
const {
  flexUserRoleValid,
  ROLES,
} = require("../utils/middleware/multiUserProtected");
const { validWorkspaceSlug } = require("../utils/middleware/validWorkspace");

async function memoryFeatureEnabled(_req, response, next) {
  const enabled = await SystemSettings.memoriesEnabled();
  if (!enabled)
    return response.status(403).json({ error: "Personalization is disabled." });
  next();
}

/**
 * Loads the memory by :memoryId and, in multi-user mode, scopes the query to the requester's userId.
 * A memory owned by another user returns null here and is indistinguishable from "not found" — 404 either way.
 */
async function validateMemoryOwner(request, response, next) {
  try {
    const clause = {
      id: Number(request.params.memoryId),
      scope: { in: ["workspace", "global"] },
    };
    if (response.locals.multiUserMode) {
      const user = await userFromSession(request, response);
      clause.userId = user?.id ?? null;
    }

    const memory = await Memory.get(clause);
    if (!memory)
      return response.status(404).json({ error: "Memory not found." });

    next();
  } catch (e) {
    console.error(e);
    return response.sendStatus(500);
  }
}

function memoryEndpoints(app) {
  if (!app) return;

  const teachAccess = [
    validatedRequest,
    flexUserRoleValid([ROLES.all]),
    validWorkspaceSlug,
  ];
  app.get("/workspaces/:slug/teach", teachAccess, async (request, response) => {
    try {
      const user = await userFromSession(request, response);
      const notes = await Memory.taughtForWorkspace(
        user?.id,
        response.locals.workspace.id
      );
      return response.json({ notes });
    } catch (error) {
      console.error("[Teach] Could not read memories:", error.message);
      return response
        .status(500)
        .json({ error: "Could not load saved notes." });
    }
  });

  app.delete(
    "/workspaces/:slug/teach/:id",
    teachAccess,
    async (request, response) => {
      const id = Number(request.params.id);
      if (!Number.isSafeInteger(id) || id < 1)
        return response.status(400).json({ error: "Invalid memory ID." });
      try {
        const user = await userFromSession(request, response);
        const deleted = await Memory.deleteTaught(
          user?.id,
          response.locals.workspace.id,
          id
        );
        if (!deleted)
          return response
            .status(404)
            .json({ error: "Saved memory not found." });
        return response.json({ deleted: true });
      } catch (error) {
        console.error("[Teach] Could not delete memory:", error.message);
        return response
          .status(500)
          .json({ error: "Could not delete the memory." });
      }
    }
  );

  app.post(
    "/workspaces/:slug/teach",
    teachAccess,
    async (request, response) => {
      try {
        const { content, replaceId } = reqBody(request) ?? {};
        if (
          typeof content !== "string" ||
          !content.trim() ||
          content.trim().length > 500
        )
          return response
            .status(400)
            .json({ error: "Enter a note of 1 to 500 characters." });

        if (
          replaceId !== undefined &&
          (!Number.isSafeInteger(replaceId) || replaceId < 1)
        )
          return response
            .status(400)
            .json({ error: "Invalid note to replace." });

        const user = await userFromSession(request, response);
        const memory = await Memory.teach(
          user?.id,
          response.locals.workspace.id,
          content.trim(),
          replaceId
        );
        if (!memory)
          return response.status(404).json({ error: "Saved note not found." });
        return response.status(replaceId ? 200 : 201).json({ memory });
      } catch (error) {
        console.error("[Teach] Could not save memory:", error.message);
        return response
          .status(500)
          .json({ error: "Could not save the note. Please try again." });
      }
    }
  );

  app.get(
    "/workspaces/:slug/memories",
    [
      validatedRequest,
      flexUserRoleValid([ROLES.all]),
      memoryFeatureEnabled,
      validWorkspaceSlug,
    ],
    async (request, response) => {
      try {
        const user = await userFromSession(request, response);
        const workspace = response.locals.workspace;

        const [globalMemories, workspaceMemories] = await Promise.all([
          Memory.globalForUser(user?.id),
          Memory.forUserWorkspace(user?.id, workspace.id),
        ]);
        response.status(200).json({
          memories: { global: globalMemories, workspace: workspaceMemories },
        });
      } catch (e) {
        console.error(e);
        return response.sendStatus(500);
      }
    }
  );

  app.post(
    "/workspaces/:slug/memories",
    [
      validatedRequest,
      flexUserRoleValid([ROLES.all]),
      memoryFeatureEnabled,
      validWorkspaceSlug,
    ],
    async (request, response) => {
      try {
        const user = await userFromSession(request, response);
        const workspace = response.locals.workspace;
        const { content, scope = "workspace" } = reqBody(request);
        const { memory, message } = await Memory.create({
          userId: user?.id,
          workspaceId: scope === "global" ? null : workspace.id,
          scope,
          content: content.trim(),
        });

        if (!memory) return response.status(400).json({ error: message });
        response.status(200).json({ memory });
      } catch (e) {
        console.error(e);
        return response.sendStatus(500);
      }
    }
  );

  app.put(
    "/memories/:memoryId",
    [
      validatedRequest,
      flexUserRoleValid([ROLES.all]),
      memoryFeatureEnabled,
      validateMemoryOwner,
    ],
    async (request, response) => {
      try {
        const memoryId = Number(request.params.memoryId);
        const { content } = reqBody(request);
        const { memory, message } = await Memory.update(memoryId, {
          content: content.trim(),
        });

        if (!memory) return response.status(400).json({ error: message });
        response.status(200).json({ memory });
      } catch (e) {
        console.error(e);
        return response.sendStatus(500);
      }
    }
  );

  app.delete(
    "/memories/:memoryId",
    [
      validatedRequest,
      flexUserRoleValid([ROLES.all]),
      memoryFeatureEnabled,
      validateMemoryOwner,
    ],
    async (request, response) => {
      try {
        const memoryId = Number(request.params.memoryId);
        await Memory.delete(memoryId);
        response.status(200).json({ success: true });
      } catch (e) {
        console.error(e);
        return response.sendStatus(500);
      }
    }
  );

  app.post(
    "/memories/:memoryId/promote",
    [
      validatedRequest,
      flexUserRoleValid([ROLES.all]),
      memoryFeatureEnabled,
      validateMemoryOwner,
    ],
    async (request, response) => {
      try {
        const memoryId = Number(request.params.memoryId);
        const { memory, message } = await Memory.promoteToGlobal(memoryId);
        if (!memory) return response.status(400).json({ error: message });

        response.status(200).json({ memory });
      } catch (e) {
        console.error(e);
        return response.sendStatus(500);
      }
    }
  );

  app.post(
    "/memories/:memoryId/demote/:slug",
    [
      validatedRequest,
      flexUserRoleValid([ROLES.all]),
      memoryFeatureEnabled,
      validateMemoryOwner,
      validWorkspaceSlug,
    ],
    async (request, response) => {
      try {
        const memoryId = Number(request.params.memoryId);
        const targetWorkspace = response.locals.workspace;

        const { memory, message } = await Memory.demoteToWorkspace(
          memoryId,
          targetWorkspace.id
        );

        if (!memory) return response.status(400).json({ error: message });
        response.status(200).json({ memory });
      } catch (e) {
        console.error(e);
        return response.sendStatus(500);
      }
    }
  );
}

module.exports = { memoryEndpoints };
