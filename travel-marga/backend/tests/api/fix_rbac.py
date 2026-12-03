import io
import os

path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'test_rbac_matrix.py')

with io.open(path, 'r', encoding='utf-8') as f:
    lines = f.readlines()

# Find the payload fix section and update it
start_idx = None
for i, line in enumerate(lines):
    if 'if payload.get("to_day_id") == "_dummy_day_2":' in line:
        start_idx = i
        break

if start_idx is not None:
    # Find the end of this if block (next blank line or headers = {})
    end_idx = start_idx
    for i in range(start_idx, len(lines)):
        if 'headers = {}' in lines[i]:
            end_idx = i
            break
    
    new_lines = [
        '        if payload.get("to_day_id") == "_dummy_day_2":\n',
        '            payload = {**payload, "to_day_id": rbac_setup["day2_id"]}\n',
        '        if payload.get("option_id") == "opt_1":\n',
        '            payload = {**payload, "option_id": poll_option_id}\n',
        '        if payload.get("photo_id") == "photo_1":\n',
        '            payload = {**payload, "photo_id": photo_id}\n',
        '\n',
    ]
    lines[start_idx:end_idx] = new_lines
    print("Payload fix updated")
else:
    print("Payload fix section not found")

# Find the POST method section and update it to handle file uploads
start_idx = None
for i, line in enumerate(lines):
    if 'elif method == "POST":' in line:
        start_idx = i
        break

if start_idx is not None:
    end_idx = start_idx
    for i in range(start_idx, len(lines)):
        if 'elif method == "DELETE":' in lines[i]:
            end_idx = i
            break
    
    new_lines = [
        '    elif method == "POST":\n',
        '        if "/photos" in path_suffix:\n',
        '            # Multipart file upload\n',
        '            files = {"file": ("photo.jpg", b"fake_image_data", "image/jpeg")}\n',
        '            resp = await client.post(url, files=files, headers=headers)\n',
        '        else:\n',
        '            resp = await client.post(url, json=payload, headers=headers)\n',
    ]
    lines[start_idx:end_idx] = new_lines
    print("POST method updated")
else:
    print("POST method section not found")

with io.open(path, 'w', encoding='utf-8') as f:
    f.writelines(lines)
print("Done")