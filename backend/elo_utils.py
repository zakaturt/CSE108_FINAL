"""Rating maths. This file reads no database.

Co-op: the team gets +1 per fixed bug and -1 per miss.
Comp: the winner takes points from each other player.
"""

PROVISIONAL_GAMES = 10

# Comp: the winner takes this many points from each loser.
COMP_STAKE = 10

# Highest band first. The first match wins.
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
    """Share of the run the team fixed: 0.0 none, 0.5 half, 1.0 every bug."""
    total = max(1, int(rounds or 1))
    fixed = max(0, min(int(solved or 0), total))
    return round(fixed / total, 4)


def coop_delta(solved, rounds):
    """Rating change for one run. Every player gets the same number.

    +1 per fix, -1 per miss. 2 of 3 fixed is +1. None fixed is -3.
    """
    total = max(1, int(rounds or 1))
    fixed = max(0, min(int(solved or 0), total))
    return fixed - (total - fixed)
