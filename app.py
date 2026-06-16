from flask import Flask, render_template, jsonify
import xml.etree.ElementTree as ET
import requests
import re
import os

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

def fetch_and_parse_feed():
    try:
        response = requests.get(FEED_URL, timeout=15)
        response.raise_for_status()
        xml_content = response.content
    except Exception as e:
        raise Exception(f"Failed to fetch feed: {str(e)}")

    root = ET.fromstring(xml_content)
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    entries = []
    for entry_node in root.findall('atom:entry', ns):
        # Extract title (usually the date, e.g., "June 15, 2026")
        title_node = entry_node.find('atom:title', ns)
        date_str = title_node.text.strip() if title_node is not None else "Unknown Date"
        
        # Extract ID
        id_node = entry_node.find('atom:id', ns)
        entry_id = id_node.text.strip() if id_node is not None else ""
        
        # Extract update timestamp
        updated_node = entry_node.find('atom:updated', ns)
        updated_str = updated_node.text.strip() if updated_node is not None else ""
        
        # Extract alternate link (source documentation url)
        link_node = entry_node.find("atom:link[@rel='alternate']", ns)
        if link_node is None:
            link_node = entry_node.find("atom:link", ns)
        alternate_url = link_node.attrib.get('href', '').strip() if link_node is not None else ''
        
        # Extract content HTML
        content_node = entry_node.find('atom:content', ns)
        content_html = content_node.text if content_node is not None else ""
        
        # Parse content HTML into sub-updates by splitting on <h3> tags
        parts = re.split(r'<h3>', content_html)
        sub_updates = []
        
        if len(parts) <= 1:
            if content_html.strip():
                sub_updates.append({
                    'type': 'General',
                    'body': content_html.strip(),
                    'id': f"{entry_id}_0"
                })
        else:
            for idx, part in enumerate(parts[1:]):
                if '</h3>' in part:
                    type_str, body_str = part.split('</h3>', 1)
                    type_str = type_str.strip()
                    body_str = body_str.strip()
                    sub_updates.append({
                        'type': type_str,
                        'body': body_str,
                        'id': f"{entry_id}_{idx}"
                    })
                else:
                    sub_updates.append({
                        'type': 'General',
                        'body': part.strip(),
                        'id': f"{entry_id}_{idx}"
                    })
        
        entries.append({
            'date': date_str,
            'updated': updated_str,
            'link': alternate_url,
            'id': entry_id,
            'updates': sub_updates
        })
        
    return entries

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    try:
        data = fetch_and_parse_feed()
        return jsonify({
            'status': 'success',
            'data': data
        })
    except Exception as e:
        return jsonify({
            'status': 'error',
            'message': str(e)
        }), 500

if __name__ == '__main__':
    app.run(host='127.0.0.1', port=5001, debug=True)
