#!/usr/bin/env bats

setup() {
	plugin="$BATS_TEST_DIRNAME/.."
	export HOME="$BATS_TEST_TMPDIR"
	unset CLAUDE_CONFIG_DIR
}

# Runs every hook plugin.json registers for the event, in order, and prints what Claude would be given.
load() {
	local command
	jq -r --arg event "$1" '.hooks[$event][].hooks[].command' "$plugin/.claude-plugin/plugin.json" |
		while read -r command; do
			CLAUDE_PLUGIN_ROOT="$plugin" bash -c "$command" <<< "{\"hook_event_name\":\"$1\"}"
		done
}

@test "the registered hooks give the whole file, for sessions and subagents" {
	for event in SessionStart SubagentStart; do
		diff "$plugin/instructions.md" <(load "$event" | jq -j .hookSpecificOutput.additionalContext)
		[ "$(load "$event" | jq -r .hookSpecificOutput.hookEventName | sort -u)" = "$event" ]
	done
}

@test "no part reaches the limit Claude Code cuts at" {
	[ "$(load SessionStart | jq -s 'map(.hookSpecificOutput.additionalContext | length) | max < 10000')" = true ]
}

@test "a machine with its own user instructions gets nothing more" {
	mkdir "$HOME/.claude"
	echo mine > "$HOME/.claude/CLAUDE.md"
	[ -z "$(load SessionStart)" ]
}
