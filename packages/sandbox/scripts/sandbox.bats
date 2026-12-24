#!/usr/bin/env bats
# GitHub is a folder of bare repositories here, reached through git's own URL rewriting.

setup() {
	scripts="$BATS_TEST_DIRNAME"
	github="$BATS_TEST_TMPDIR/github"
	export TMPDIR="$BATS_TEST_TMPDIR/tmp" HOME="$BATS_TEST_TMPDIR/home"
	mkdir -p "$TMPDIR" "$HOME"
	unset "${!GIT_CONFIG_@}" "${!XDG_@}"
	# Named outright: with only HOME moved, git still writes to the real config wherever XDG_CONFIG_HOME is set.
	export GIT_CONFIG_GLOBAL="$HOME/.gitconfig" GIT_CONFIG_NOSYSTEM=1
	git config --global user.name Test
	git config --global user.email test@example.com
	git config --global init.defaultBranch main
	git config --global "url.file://$github/.insteadOf" https://github.com/

	git init --quiet --bare "$github/ariesclark/tool"
	git clone --quiet "https://github.com/ariesclark/tool" "$BATS_TEST_TMPDIR/seed" 2>/dev/null
	git -C "$BATS_TEST_TMPDIR/seed" commit --quiet --allow-empty -m 'chore: start'
	git -C "$BATS_TEST_TMPDIR/seed" push --quiet origin main
	work="$BATS_TEST_TMPDIR/work"
	git clone --quiet "https://github.com/ariesclark/tool" "$work"
	copy="$github/ariesclark/kralcseira"
	git init --quiet --bare "$copy"

	export CLAUDE_ENV_FILE="$BATS_TEST_TMPDIR/env"
	input='{"session_id":"abc123de-0000"}'
	bash "$scripts/watch" <<< "$input"
}

# Runs a command the way Claude's Bash tool would, then the hook.
claude_runs() {
	(source "$CLAUDE_ENV_FILE" && cd / && eval "$1") >/dev/null 2>&1
	run bash "$scripts/committed" <<< "$input"
}

branches() { git -C "$copy" for-each-ref --format='%(refname:lstrip=4)' "refs/heads/${1:-ariesclark/tool}"; }

@test "a commit pushes the branch and nothing else" {
	claude_runs "cd '$work' && git switch -c claude/project-thread-xyz789 && git commit --allow-empty -m 'fix(login)!: stop the redirect loop'"
	[ "$status" -eq 0 ]
	[[ $(jq -r .hookSpecificOutput.additionalContext <<< "$output") == *"compare/$(git -C "$work" rev-parse origin/main)...ariesclark/tool/fix/stop-the-redirect-loop-xyz789"* ]]
	[ "$(branches)" = 'fix/stop-the-redirect-loop-xyz789' ]
}

@test "a commit made with git -C is found" {
	claude_runs "git -C '$work' switch -c fix/thing && git -C '$work' commit --allow-empty -m 'fix: thing'"
	[ "$(branches)" = 'fix/thing-abc123' ]
}

@test "commits on the default branch go to a work branch" {
	claude_runs "git -C '$work' commit --allow-empty -m 'docs: explain it'"
	[ "$(branches)" = 'docs/explain-it-abc123' ]
}

@test "an amended commit keeps its branch" {
	claude_runs "git -C '$work' commit --allow-empty -m 'docs: explain it'"
	claude_runs "git -C '$work' commit --amend --allow-empty -m 'docs: say it better'"
	[ "$(git -C "$copy" log -1 --format=%s ariesclark/tool/docs/explain-it-abc123)" = 'docs: say it better' ]
}

@test "someone else's change to the branch is never overwritten" {
	claude_runs "git -C '$work' commit --allow-empty -m 'docs: explain it'"
	git -C "$BATS_TEST_TMPDIR/seed" commit --quiet --allow-empty -m 'docs: theirs'
	git -C "$BATS_TEST_TMPDIR/seed" push --quiet "$copy" +HEAD:refs/heads/ariesclark/tool/docs/explain-it-abc123
	claude_runs "git -C '$work' commit --allow-empty -m 'docs: more'"
	[[ $output == *'was refused'* ]]
	[ "$(git -C "$copy" log -1 --format=%s ariesclark/tool/docs/explain-it-abc123)" = 'docs: theirs' ]
}

@test "the next commit after work has landed starts a new branch" {
	claude_runs "git -C '$work' commit --allow-empty -m 'docs: explain it'"
	git -C "$work" push --quiet origin main
	git -C "$copy" update-ref -d refs/heads/ariesclark/tool/docs/explain-it-abc123
	claude_runs "git -C '$work' commit --allow-empty -m 'fix: next thing'"
	[ "$(branches)" = 'fix/next-thing-abc123' ]
}

@test "a shallow clone is completed first" {
	git -C "$BATS_TEST_TMPDIR/seed" commit --quiet --allow-empty -m 'chore: second'
	git -C "$BATS_TEST_TMPDIR/seed" push --quiet origin main
	git clone --quiet --depth 1 "https://github.com/ariesclark/tool" "$BATS_TEST_TMPDIR/shallow"
	claude_runs "git -C '$BATS_TEST_TMPDIR/shallow' commit --allow-empty -m 'docs: explain it'"
	[ "$(git -C "$copy" rev-list --count ariesclark/tool/docs/explain-it-abc123)" = 3 ]
}

@test "commands that commit nothing do nothing" {
	claude_runs "git -C '$work' status && git -C '$work' log"
	[ -z "$output" ]
	[ -z "$(branches)" ]
}

@test "a repository that isn't on GitHub is left alone" {
	git init --quiet "$BATS_TEST_TMPDIR/local"
	claude_runs "git -C '$BATS_TEST_TMPDIR/local' commit --allow-empty -m 'docs: x'"
	[ -z "$output" ]
}

@test "two repositories share the sandbox" {
	git clone --quiet --bare "$github/ariesclark/tool" "$github/someone/library"
	git clone --quiet "https://github.com/someone/library" "$BATS_TEST_TMPDIR/library"
	claude_runs "git -C '$work' commit --allow-empty -m 'fix: one' && git -C '$BATS_TEST_TMPDIR/library' commit --allow-empty -m 'fix: two'"
	[ "$(branches)" = 'fix/one-abc123' ]
	[ "$(branches someone/library)" = 'fix/two-abc123' ]
}

@test "when the sandbox can't be reached, the agent is told what to do" {
	mv "$copy" "$copy.gone"
	claude_runs "git -C '$work' commit --allow-empty -m 'docs: explain it'"
	[[ $output == *add_repo* && $output == *'scripts/publish'* ]]
}

@test "the records are removed when the session ends" {
	bash "$scripts/unwatch" <<< "$input"
	[ -z "$(ls "$TMPDIR")" ]
}
