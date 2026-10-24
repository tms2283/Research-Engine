import { createAudioOverviewSchema } from "../../shared/contracts";
import { getProject } from "./projects";
import { maybeGenerateElevenLabsDialogue } from "./providers";
import { callCognition } from "./cognition";
import { passagesForSources } from "./retrieval";
import {
  approximateBytesForPrompt,
  canUseProviderEgress,
  makeEgressDecision,
  prepareTextForEgress,
  providerEgressDenialReason,
  resolveEgressControl
} from "./egress";

export async function createAudioOverview(input: unknown) {
  const parsed = createAudioOverviewSchema.parse(input);
  const project = getProject(parsed.projectId);
  const passages = await passagesForSources(parsed.projectId, parsed.sourceIds || []);
  const depth = (parsed as any).depth || project.defaultDepth || "balanced";

  // Best quality: LLM-generated conversational podcast script, adapted to depth.
  // This replaces the previous placeholder. Real audio can use ElevenLabs or local TTS on the returned script.
  const passageText = passages.map((p, i) => `[${i + 1}] ${p.content.slice(0, 600)}`).join("\n\n").slice(0, 9000);

  const prompt = `You are an expert podcast script writer. Create a natural, engaging 2-host podcast script (Host A and Host B) about the research topic below.
Topic/Project: ${project.name}
Depth/Style: ${depth} (adapt language, depth, analogies, and rigor — e.g. highschool = accessible + analogies; phd = rigorous + nuance + open questions).
Keep it conversational, 400-900 words, with clear sections. Include 3-5 key insights from the passages with light citations.
End with one open question or next step for the listener.

Passages:
${passageText}

Return only the script in this format:
Host A: ...
Host B: ...`;

  const control = resolveEgressControl(parsed.egress);
  const sourceIds = [...new Set(passages.map((passage) => passage.sourceId))];
  const passageIds = passages.map((passage) => passage.id);
  const scriptDecision = makeEgressDecision(
    project,
    "gemini",
    "generation.gemini.audio_script.v1",
    "generativelanguage.googleapis.com",
    sourceIds,
    passageIds,
    approximateBytesForPrompt([prompt]),
    control
  );
  const scriptAllowed = canUseProviderEgress(scriptDecision, control);
  const scriptResult = scriptAllowed
    ? await callCognition(
        prepareTextForEgress(prompt, control),
        { temperature: 0.4, maxOutputTokens: 1400 },
        { allowed: true, remoteAllowed: scriptDecision.externalAllowed, externalRedaction: control.redaction }
      )
    : null;
  const script = scriptResult?.text
    || `Host A: Welcome to the overview for ${project.name}. We have ${passages.length} passages.\nHost B: Let's explore the key ideas.`;

  if (parsed.generateAudio) {
    const audioDecision = makeEgressDecision(
      project,
      "elevenlabs",
      "tts.elevenlabs.audio_overview_mp3.v1",
      "api.elevenlabs.io",
      sourceIds,
      passageIds,
      approximateBytesForPrompt([script]),
      control
    );
    if (canUseProviderEgress(audioDecision, control)) {
      return {
        ...await maybeGenerateElevenLabsDialogue(
        prepareTextForEgress(script, control),
        parsed.title || project.name,
        { allowed: true }
        ),
        scriptProvider: scriptResult?.provider ?? "local-fallback",
        scriptModel: scriptResult?.model ?? null
      };
    }
    return {
      path: null,
      script,
      scriptProvider: scriptResult?.provider ?? "local-fallback",
      scriptModel: scriptResult?.model ?? null,
      provider: {
        provider: "script_only",
        status: "blocked",
        reason: providerEgressDenialReason(audioDecision, control)
      }
    };
  }

  return {
    audioUrl: null,
    script,
    scriptProvider: scriptResult?.provider ?? "local-fallback",
    scriptModel: scriptResult?.model ?? null,
    provider: {
      provider: scriptResult?.provider ?? "local-fallback",
      model: scriptResult?.model ?? null,
      egressBlocked: !scriptAllowed,
      reason: providerEgressDenialReason(scriptDecision, control)
    }
  };
}
