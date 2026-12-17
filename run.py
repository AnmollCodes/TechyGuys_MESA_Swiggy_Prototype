from mesa.api import create_app
app = create_app("mesa.db", "catalog.json")
if __name__ == "__main__":
    app.run(port=8742, debug=False)
