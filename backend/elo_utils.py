"""Rating maths. This file does not read the database."""

PROVISIONAL_GAMES = 10

# Points the comp winner takes from each loser.
COMP_STAKE = 10

# Highest tier first.
TIERS = (
    (180, "Grand Debugger"),
    (150, "Patch Master"),
    (120, "Bug Hunter"),
    (90, "Stack Tracer"),
    (0, "Syntax Novice"),
)


def tier_for(elo):
    for floor, name in TIERS:
        if elo >= floor:
            return name
    return TIERS[-1][1]


def is_provisional(games_played):
    return games_played < PROVISIONAL_GAMES


def share_score(solved, rounds):
    """Fixed bugs as a share of the run, from 0 to 1."""
    total = max(1, int(rounds or 1))
    fixed = max(0, min(int(solved or 0), total))
    return round(fixed / total, 4)


def coop_delta(solved, rounds):
    """Rating change for one run: +1 per fix, -1 per miss."""
    total = max(1, int(rounds or 1))
    fixed = max(0, min(int(solved or 0), total))
    return fixed - (total - fixed)
