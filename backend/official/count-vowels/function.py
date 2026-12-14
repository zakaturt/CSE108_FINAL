def count_vowels(text):
    count = 0
    for ch in text:
        if ch in "aeio":
            count += 1
    return count