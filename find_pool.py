import os
for d in os.listdir('src/lib'):
    full = os.path.join('src/lib', d)
    if os.path.isdir(full):
        print(repr(d))