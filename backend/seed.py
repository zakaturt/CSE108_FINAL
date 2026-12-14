"""Load 12 bugs and the demo admin account.

Run it as often as you like: existing bugs and accounts stay as they are.
"""

import json
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.dirname(__file__)))

from app import app  # noqa: E402
from auth_utils import hash_password  # noqa: E402
from extensions import db  # noqa: E402
from models import STATUS_APPROVED, BugChallenge, User  # noqa: E402

ADMIN_USERNAME = "admin"
ADMIN_PASSWORD = "admin123"


def _case(args, expected):
    return {"args": args, "expected": expected}


# One nudge per bug. It points at the smell, never at the fix.
HINTS = {
    "Sum the array": (
        "The loop adds nums[i] to sum, but it starts at i = 1. Trace total([2, 5, 3]) "
        "by hand: which of the three numbers never reaches sum?"
    ),
    "Reverse the word": (
        "split and reverse both work. Look at what the function returns: it is still a list "
        "of characters, and the tests compare text. Find the step that turns a list back "
        "into one string."
    ),
    "Largest without sorting": (
        'sort() with no comparator orders values as text, so "10" lands below "9". '
        "Compare the case [1, 2, 3] (passes) with [10, 9, 1] (fails). What rule makes "
        "sort order them by size?"
    ),
    "Count the vowels": (
        "The pattern finds a vowel, but match() stops at the first one, so every word "
        "counts 0 or 1. 'beautiful' holds 5 vowels and reports 1."
    ),
    "Fizz for numbers": (
        "The three Fizz and Buzz branches are right. When no branch matches, the code "
        "returns n itself, and the test for 7 expects text. Check the type on that "
        "last return path."
    ),
    "Title case keeps shouting": (
        'You uppercase the first letter, then copy the rest of the word exactly as typed, '
        'so "tHE" keeps its capital letters. Which part of each word still has to change?'
    ),
    "Unique values only": (
        'Read the filter as a question: "have I seen this number before?" The code returns '
        "true for a repeat and false for a new value, so it keeps the wrong half. A first "
        "sighting should stay."
    ),
    "Palindrome casing": (
        "'racecar' passes and 'Racecar' fails, so the logic is right and only the letter "
        "case differs. Find a place to make both sides the same case before the "
        "equality check."
    ),
    "Average score": (
        "The sum is correct: [2, 4] adds to 6. The divisor is one larger than the number "
        "of values. Compare the divisor with nums.length."
    ),
    "Factorial off by one factor": (
        "Work out factorial(4) on paper: the loop multiplies 1, 2 and 3 and gives 6. The "
        "highest factor is missing. Look at where the loop stops, then keep 0! and 1! "
        "equal to 1."
    ),
    "Even numbers filter": (
        "filter keeps a value when the predicate is truthy. n % 2 gives 0 for an even "
        "number and 1 for an odd one, so the even values are dropped. Ask the predicate "
        "a yes/no question about being even."
    ),
    "Initials of a name": (
        'part.slice(1, 1) starts and ends at the same place, so it always gives "". '
        "slice needs the start before the end. You want only the first letter "
        "of each part."
    ),
}


CHALLENGES = [
    {
        "title": "Sum the array",
        "prompt": (
            "total(nums) should add every number in the list, but the answer is always "
            "short by one value. Find the line that skips work and fix it."
        ),
        "fn_name": "total",
        "difficulty": "easy",
        "buggy_code": (
            "function total(nums) {\n"
            "  let sum = 0;\n"
            "  for (let i = 1; i < nums.length; i++) {\n"
            "    sum += nums[i];\n"
            "  }\n"
            "  return sum;\n"
            "}\n"
        ),
        "test_cases": [
            _case([[]], 0),
            _case([[[2, 5, 3]]], 10),
            _case([[[-1, 1]]], 0),
            _case([[[4]]], 4),
        ],
    },
    {
        "title": "Reverse the word",
        "prompt": (
            "reverseWord('abc') returns the characters in the right order but the tests "
            "compare strings, so every case fails. Return a string, not a list."
        ),
        "fn_name": "reverseWord",
        "difficulty": "easy",
        "buggy_code": (
            "function reverseWord(word) {\n"
            "  return word.split(\"\").reverse();\n"
            "}\n"
        ),
        "test_cases": [
            _case(["abc"], "cba"),
            _case(["a"], "a"),
            _case(["hello"], "olleh"),
        ],
    },
    {
        "title": "Largest without sorting",
        "prompt": (
            "largest(nums) works for single digits but returns the wrong number once a "
            "value has two digits. The list is being ordered by an unexpected rule."
        ),
        "fn_name": "largest",
        "difficulty": "medium",
        "buggy_code": (
            "function largest(nums) {\n"
            "  return nums.sort().pop();\n"
            "}\n"
        ),
        "test_cases": [
            _case([[[1, 2, 3]]], 3),
            _case([[[10, 9, 1]]], 10),
            _case([[[100, 2, 30]]], 100),
            _case([[[-5, -1]]], -1),
        ],
    },
    {
        "title": "Count the vowels",
        "prompt": (
            "countVowels('beautiful') should be 5 but comes back as 1. Every longer word "
            "gets the same wrong answer."
        ),
        "fn_name": "countVowels",
        "difficulty": "easy",
        "buggy_code": (
            "function countVowels(text) {\n"
            "  const matches = text.match(/[aeiou]/i);\n"
            "  return matches ? matches.length : 0;\n"
            "}\n"
        ),
        "test_cases": [
            _case(["beautiful"], 5),
            _case(["rhythm"], 0),
            _case(["AEIOU"], 5),
        ],
    },
    {
        "title": "Fizz for numbers",
        "prompt": (
            "fizzValue(n) is right for 3, 5, and 15, but a plain number comes back as a "
            "number instead of text. The tests compare strings."
        ),
        "fn_name": "fizzValue",
        "difficulty": "easy",
        "buggy_code": (
            "function fizzValue(n) {\n"
            "  if (n % 15 === 0) return \"FizzBuzz\";\n"
            "  if (n % 3 === 0) return \"Fizz\";\n"
            "  if (n % 5 === 0) return \"Buzz\";\n"
            "  return n;\n"
            "}\n"
        ),
        "test_cases": [
            _case([7], "7"),
            _case([3], "Fizz"),
            _case([5], "Buzz"),
            _case([15], "FizzBuzz"),
        ],
    },
    {
        "title": "Title case keeps shouting",
        "prompt": (
            "titleCase('hello world') works, but mixed-case input keeps its old capital "
            "letters in the middle of words."
        ),
        "fn_name": "titleCase",
        "difficulty": "medium",
        "buggy_code": (
            "function titleCase(text) {\n"
            "  return text\n"
            "    .split(\" \")\n"
            "    .map((word) => word[0].toUpperCase() + word.slice(1))\n"
            "    .join(\" \");\n"
            "}\n"
        ),
        "test_cases": [
            _case(["hello world"], "Hello World"),
            _case(["tHE bug"], "The Bug"),
            _case(["mIxEd CaSe"], "Mixed Case"),
        ],
    },
    {
        "title": "Unique values only",
        "prompt": (
            "unique(nums) is supposed to drop repeats, but it returns only the values that "
            "appeared more than once — and keeps each repeat."
        ),
        "fn_name": "unique",
        "difficulty": "hard",
        "buggy_code": (
            "function unique(nums) {\n"
            "  const seen = new Set();\n"
            "  return nums.filter((n) => {\n"
            "    if (seen.has(n)) return true;\n"
            "    seen.add(n);\n"
            "    return false;\n"
            "  });\n"
            "}\n"
        ),
        "test_cases": [
            _case([[[1, 2, 2, 3]]], [1, 2, 3]),
            _case([[[5, 5, 5]]], [5]),
            _case([[[7]]], [7]),
        ],
    },
    {
        "title": "Palindrome casing",
        "prompt": (
            "isPalindrome('racecar') is true but isPalindrome('Racecar') is false. "
            "Capital letters should not matter."
        ),
        "fn_name": "isPalindrome",
        "difficulty": "medium",
        "buggy_code": (
            "function isPalindrome(text) {\n"
            "  const flipped = text.split(\"\").reverse().join(\"\");\n"
            "  return flipped === text;\n"
            "}\n"
        ),
        "test_cases": [
            _case(["racecar"], True),
            _case(["Racecar"], True),
            _case(["hello"], False),
        ],
    },
    {
        "title": "Average score",
        "prompt": (
            "average([2, 4]) should be 3 but returns 2. The total is right — the count is "
            "not."
        ),
        "fn_name": "average",
        "difficulty": "medium",
        "buggy_code": (
            "function average(nums) {\n"
            "  let sum = 0;\n"
            "  for (const n of nums) {\n"
            "    sum += n;\n"
            "  }\n"
            "  return sum / (nums.length + 1);\n"
            "}\n"
        ),
        "test_cases": [
            _case([[[2, 4]]], 3),
            _case([[[10, 20, 30]]], 20),
            _case([[[5]]], 5),
        ],
    },
    {
        "title": "Factorial off by one factor",
        "prompt": (
            "factorial(4) returns 6 and factorial(6) returns 120. The smallest inputs look "
            "fine, which hides the missing multiplication."
        ),
        "fn_name": "factorial",
        "difficulty": "hard",
        "buggy_code": (
            "function factorial(n) {\n"
            "  let result = 1;\n"
            "  for (let i = 1; i < n; i++) {\n"
            "    result *= i;\n"
            "  }\n"
            "  return result;\n"
            "}\n"
        ),
        "test_cases": [
            _case([0], 1),
            _case([1], 1),
            _case([4], 24),
            _case([6], 720),
        ],
    },
    {
        "title": "Even numbers filter",
        "prompt": (
            "evensOnly([1, 2, 3, 4]) returns the odd numbers. The predicate is asking the "
            "wrong question."
        ),
        "fn_name": "evensOnly",
        "difficulty": "easy",
        "buggy_code": (
            "function evensOnly(nums) {\n"
            "  return nums.filter((n) => n % 2);\n"
            "}\n"
        ),
        "test_cases": [
            _case([[[1, 2, 3, 4]]], [2, 4]),
            _case([[[2, 4]]], [2, 4]),
            _case([[[1, 3]]], []),
        ],
    },
    {
        "title": "Initials of a name",
        "prompt": (
            "initials('Ada Lovelace') should be 'AL' but comes back as an empty string. "
            "Something is taking a slice of nothing."
        ),
        "fn_name": "initials",
        "difficulty": "medium",
        "buggy_code": (
            "function initials(fullName) {\n"
            "  return fullName\n"
            "    .split(\" \")\n"
            "    .map((part) => part.slice(1, 1))\n"
            "    .join(\"\");\n"
            "}\n"
        ),
        "test_cases": [
            _case(["Ada Lovelace"], "AL"),
            _case(["grace brewster hopper"], "GBH"),
            _case(["Ada"], "A"),
        ],
    },
]


def seed():
    with app.app_context():
        db.create_all()

        admin = User.query.filter(db.func.lower(User.username) == ADMIN_USERNAME).first()
        if admin is None:
            admin = User(
                username=ADMIN_USERNAME,
                password_hash=hash_password(ADMIN_PASSWORD),
                is_admin=True,
            )
            db.session.add(admin)
            db.session.flush()
        elif not admin.is_admin:
            admin.is_admin = True

        created = 0
        hinted = 0
        for spec in CHALLENGES:
            hint = HINTS.get(spec["title"], "")
            existing = BugChallenge.query.filter(
                db.func.lower(BugChallenge.title) == spec["title"].lower()
            ).first()
            if existing:
                # Swap an old answer-style hint for the nudge.
                if hint and existing.hint != hint:
                    existing.hint = hint
                    hinted += 1
                continue
            db.session.add(
                BugChallenge(
                    title=spec["title"],
                    prompt=spec["prompt"],
                    hint=hint,
                    buggy_code=spec["buggy_code"],
                    fn_name=spec["fn_name"],
                    test_cases_json=json.dumps(spec["test_cases"]),
                    difficulty=spec["difficulty"],
                    status=STATUS_APPROVED,
                    author_id=admin.id,
                )
            )
            created += 1
        db.session.commit()

        print(
            f"seed ok: {created} new challenge(s), {hinted} hint(s) synced, "
            f"{BugChallenge.query.count()} challenges, "
            f"{User.query.count()} user(s)"
        )


if __name__ == "__main__":
    seed()
