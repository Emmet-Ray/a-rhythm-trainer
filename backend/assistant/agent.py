"""共享 Agent 和单轮运行限制。"""

from pydantic_ai import Agent, Tool

from assistant.context import assistant_instructions
from assistant.tools.propose_rhythm_exercise import propose_rhythm_exercise

RUN_TIMEOUT_SECONDS = 120

rhythm_agent = Agent(
    name="rhythm_agent",
    instructions=assistant_instructions(),
    tools=[Tool(propose_rhythm_exercise, sequential=True)],
    model_settings={"parallel_tool_calls": False},
)
